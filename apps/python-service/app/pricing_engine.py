from __future__ import annotations

import csv
import io
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class LineItemInput(BaseModel):
    sku_code: str = Field(min_length=2, max_length=64)
    seller_id: str = Field(min_length=1)
    unit_price_cents: int = Field(ge=0)
    quantity: int = Field(ge=1, le=1000)
    commission_bps: int = Field(default=1000, ge=0, le=5000)


class PromotionRule(BaseModel):
    code: str
    discount_type: Literal["PERCENTAGE", "FIXED_CENTS"]
    value: int = Field(gt=0)
    min_subtotal_cents: int = Field(default=0, ge=0)


class PricingCalculationRequest(BaseModel):
    items: List[LineItemInput] = Field(min_length=1)
    promotion: Optional[PromotionRule] = None


class LineItemBreakdown(BaseModel):
    sku_code: str
    seller_id: str
    gross_cents: int
    commission_cents: int
    seller_net_cents: int


class PricingCalculationResponse(BaseModel):
    subtotal_cents: int
    discount_cents: int
    shipping_cents: int
    total_cents: int
    total_commission_cents: int
    items: List[LineItemBreakdown]


def calculate_commission_cents(gross_cents: int, commission_bps: int) -> int:
    """Deterministic half-up rounding in integer cents."""
    amount = (Decimal(gross_cents) * Decimal(commission_bps)) / Decimal(10000)
    return int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def calculate_pricing(req: PricingCalculationRequest) -> PricingCalculationResponse:
    subtotal_cents = 0
    total_commission_cents = 0
    breakdowns: List[LineItemBreakdown] = []

    for item in req.items:
        gross = item.unit_price_cents * item.quantity
        commission = calculate_commission_cents(gross, item.commission_bps)
        seller_net = gross - commission

        subtotal_cents += gross
        total_commission_cents += commission
        breakdowns.append(
            LineItemBreakdown(
                sku_code=item.sku_code,
                seller_id=item.seller_id,
                gross_cents=gross,
                commission_cents=commission,
                seller_net_cents=seller_net,
            )
        )

    discount_cents = 0
    if req.promotion and subtotal_cents >= req.promotion.min_subtotal_cents:
        if req.promotion.discount_type == "PERCENTAGE":
            pct = min(100, req.promotion.value)
            discount_cents = int(
                (Decimal(subtotal_cents) * Decimal(pct) / Decimal(100)).quantize(
                    Decimal("1"), rounding=ROUND_HALF_UP
                )
            )
        else:
            discount_cents = min(subtotal_cents, req.promotion.value)

    shipping_cents = 0 if subtotal_cents >= 10000 else 799
    total_cents = max(0, subtotal_cents - discount_cents + shipping_cents)

    return PricingCalculationResponse(
        subtotal_cents=subtotal_cents,
        discount_cents=discount_cents,
        shipping_cents=shipping_cents,
        total_cents=total_cents,
        total_commission_cents=total_commission_cents,
        items=breakdowns,
    )


class NormalizedFeedItem(BaseModel):
    sku_code: str
    title: str
    category: str
    price_cents: int
    stock: int

    @field_validator("sku_code")
    @classmethod
    def normalize_sku(cls, v: str) -> str:
        return v.strip().upper()


class FeedNormalizationResult(BaseModel):
    processed_count: int
    rejected_count: int
    items: List[NormalizedFeedItem]
    errors: List[Dict[str, str]]


def normalize_csv_feed(csv_text: str) -> FeedNormalizationResult:
    """Deterministically parses, validates, and normalizes bulk seller catalog CSV feeds."""
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    items: List[NormalizedFeedItem] = []
    errors: List[Dict[str, str]] = []
    seen_skus = set()

    for row_idx, row in enumerate(reader, start=2):
        try:
            sku_code = (row.get("sku_code") or "").strip().upper()
            if not sku_code or sku_code in seen_skus:
                raise ValueError("Missing or duplicate sku_code")

            title = " ".join((row.get("title") or "").split())
            if len(title) < 2:
                raise ValueError("Title too short")

            category = (row.get("category") or "General").strip().title()
            price_dollars = Decimal((row.get("price") or "").strip())
            if price_dollars < 0:
                raise ValueError("Negative price not allowed")
            price_cents = int((price_dollars * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))

            stock = int((row.get("stock") or "0").strip())
            if stock < 0:
                raise ValueError("Negative stock not allowed")

            seen_skus.add(sku_code)
            items.append(
                NormalizedFeedItem(
                    sku_code=sku_code,
                    title=title,
                    category=category,
                    price_cents=price_cents,
                    stock=stock,
                )
            )
        except Exception as exc:
            errors.append({"row": str(row_idx), "reason": str(exc)})

    # Sort deterministically by sku_code
    items.sort(key=lambda x: x.sku_code)
    return FeedNormalizationResult(
        processed_count=len(items),
        rejected_count=len(errors),
        items=items,
        errors=errors,
    )
