from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .pricing_engine import (
    FeedNormalizationResult,
    PricingCalculationRequest,
    PricingCalculationResponse,
    calculate_pricing,
    normalize_csv_feed,
)
from .recommender import (
    RecommendationRequest,
    RecommendationResponse,
    generate_recommendations,
)

app = FastAPI(
    title="MarketSphere Python Pricing, Feed & Recommendation Service",
    version="1.0.0",
)


class CsvFeedRequest(BaseModel):
    csv_content: str


@app.get("/health")
def health():
    return {"status": "ok", "service": "marketsphere-python-service"}


@app.post("/pricing/calculate", response_model=PricingCalculationResponse)
def pricing_calculate(req: PricingCalculationRequest):
    return calculate_pricing(req)


@app.post("/feeds/normalize", response_model=FeedNormalizationResult)
def feeds_normalize(req: CsvFeedRequest):
    if not req.csv_content.strip():
        raise HTTPException(status_code=400, detail="csv_content must not be empty")
    return normalize_csv_feed(req.csv_content)


@app.post("/recommendations", response_model=RecommendationResponse)
def recommendations(req: RecommendationRequest):
    return generate_recommendations(req)
