import time
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_pricing_calculation_with_promotion_and_commission():
    payload = {
        "items": [
            {
                "sku_code": "AERO-PRO-BLK",
                "seller_id": "seller-1",
                "unit_price_cents": 15000,
                "quantity": 2,
                "commission_bps": 1000,
            }
        ],
        "promotion": {
            "code": "WELCOME10",
            "discount_type": "PERCENTAGE",
            "value": 10,
            "min_subtotal_cents": 5000,
        },
    }
    res = client.post("/pricing/calculate", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["subtotal_cents"] == 30000
    assert data["discount_cents"] == 3000
    assert data["shipping_cents"] == 0  # Free shipping >= $100
    assert data["total_cents"] == 27000
    assert data["total_commission_cents"] == 3000
    assert data["items"][0]["seller_net_cents"] == 27000


def test_pricing_invalid_input_returns_422():
    res = client.post("/pricing/calculate", json={"items": []})
    assert res.status_code == 422


def test_csv_feed_normalization_and_error_handling():
    csv_data = """sku_code,title,category,price,stock
    aero-1 ,  AeroPods   Pro , audio , 149.99 , 10
    bad-neg , Bad Item , audio , -5.00 , 2
    aero-1 , Duplicate SKU , audio , 10.00 , 1
    """
    res = client.post("/feeds/normalize", json={"csv_content": csv_data})
    assert res.status_code == 200
    data = res.json()
    assert data["processed_count"] == 1
    assert data["rejected_count"] == 2
    assert data["items"][0]["sku_code"] == "AERO-1"
    assert data["items"][0]["price_cents"] == 14999


def test_bulk_feed_benchmark_1000_rows():
    rows = ["sku_code,title,category,price,stock"] + [
        f"SKU-{i},Product {i},Electronics,{10 + (i % 50)}.99,{i % 100}"
        for i in range(1000)
    ]
    start = time.perf_counter()
    res = client.post("/feeds/normalize", json={"csv_content": "\n".join(rows)})
    elapsed = time.perf_counter() - start
    assert res.status_code == 200
    assert res.json()["processed_count"] == 1000
    assert elapsed < 2.0
