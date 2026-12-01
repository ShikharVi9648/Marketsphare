from __future__ import annotations

from collections import Counter, defaultdict
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class CatalogProduct(BaseModel):
    product_id: str
    title: str
    category: str
    popularity_score: float = Field(default=1.0, ge=0.0)


class InteractionEvent(BaseModel):
    user_id: str
    product_id: str
    event_type: str = "view"  # view | cart | purchase


class RecommendationRequest(BaseModel):
    user_id: Optional[str] = None
    category_hint: Optional[str] = None
    limit: int = Field(default=5, ge=1, le=20)
    catalog: List[CatalogProduct] = Field(default_factory=list)
    interactions: List[InteractionEvent] = Field(default_factory=list)


class RecommendedProduct(BaseModel):
    product_id: str
    title: str
    category: str
    score: float
    explanation: str


class RecommendationResponse(BaseModel):
    strategy: str
    recommendations: List[RecommendedProduct]


EVENT_WEIGHTS: Dict[str, float] = {
    "view": 1.0,
    "cart": 2.5,
    "purchase": 4.0,
}


def generate_recommendations(req: RecommendationRequest) -> RecommendationResponse:
    if not req.catalog:
        return RecommendationResponse(strategy="empty_catalog", recommendations=[])

    catalog_map = {p.product_id: p for p in req.catalog}

    # Check if user has interaction history
    user_items = {
        ev.product_id
        for ev in req.interactions
        if req.user_id and ev.user_id == req.user_id and ev.product_id in catalog_map
    }

    if user_items:
        # Build item-to-item co-occurrence scores from all users
        user_baskets: Dict[str, Dict[str, float]] = defaultdict(dict)
        for ev in req.interactions:
            weight = EVENT_WEIGHTS.get(ev.event_type, 1.0)
            prev = user_baskets[ev.user_id].get(ev.product_id, 0.0)
            user_baskets[ev.user_id][ev.product_id] = max(prev, weight)

        candidate_scores: Counter[str] = Counter()
        for other_user, basket in user_baskets.items():
            if other_user == req.user_id:
                continue
            overlap = sum(basket.get(pid, 0.0) for pid in user_items)
            if overlap > 0:
                for pid, w in basket.items():
                    if pid not in user_items and pid in catalog_map:
                        candidate_scores[pid] += overlap * w

        if candidate_scores:
            ranked = sorted(
                candidate_scores.items(),
                key=lambda kv: (-kv[1], kv[0]),
            )[: req.limit]
            recs = [
                RecommendedProduct(
                    product_id=pid,
                    title=catalog_map[pid].title,
                    category=catalog_map[pid].category,
                    score=round(score, 3),
                    explanation="Frequently viewed or purchased by shoppers with similar history",
                )
                for pid, score in ranked
            ]
            return RecommendationResponse(strategy="collaborative_cooccurrence", recommendations=recs)

    # Explainable cold-start fallback when no user history or no overlap exists
    candidates = [p for p in req.catalog if p.product_id not in user_items]
    if req.category_hint:
        hint = req.category_hint.strip().lower()
        candidates.sort(
            key=lambda p: (
                0 if p.category.lower() == hint else 1,
                -p.popularity_score,
                p.product_id,
            )
        )
        strategy = "cold_start_category_popularity"
        explanation = f"Popular item prioritized by '{req.category_hint}' category fallback"
    else:
        candidates.sort(key=lambda p: (-p.popularity_score, p.product_id))
        strategy = "cold_start_popularity"
        explanation = "Top popular item fallback (no prior browsing/purchase history)"

    recs = [
        RecommendedProduct(
            product_id=p.product_id,
            title=p.title,
            category=p.category,
            score=round(p.popularity_score, 3),
            explanation=explanation,
        )
        for p in candidates[: req.limit]
    ]
    return RecommendationResponse(strategy=strategy, recommendations=recs)
