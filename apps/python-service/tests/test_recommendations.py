from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

SAMPLE_CATALOG = [
    {"product_id": "p1", "title": "AeroPods Pro", "category": "Audio", "popularity_score": 9.5},
    {"product_id": "p2", "title": "KeyForge 75", "category": "Peripherals", "popularity_score": 8.0},
    {"product_id": "p3", "title": "Lumina 4K", "category": "Monitors", "popularity_score": 7.2},
    {"product_id": "p4", "title": "Studio Mic", "category": "Audio", "popularity_score": 6.8},
]


def test_collaborative_recommendations():
    payload = {
        "user_id": "u1",
        "limit": 2,
        "catalog": SAMPLE_CATALOG,
        "interactions": [
            {"user_id": "u1", "product_id": "p1", "event_type": "purchase"},
            {"user_id": "u2", "product_id": "p1", "event_type": "purchase"},
            {"user_id": "u2", "product_id": "p4", "event_type": "cart"},
            {"user_id": "u2", "product_id": "p3", "event_type": "view"},
        ],
    }
    res = client.post("/recommendations", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["strategy"] == "collaborative_cooccurrence"
    assert data["recommendations"][0]["product_id"] == "p4"


def test_cold_start_explainable_fallback():
    payload = {
        "user_id": "new-user",
        "category_hint": "Audio",
        "limit": 2,
        "catalog": SAMPLE_CATALOG,
        "interactions": [],
    }
    res = client.post("/recommendations", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["strategy"] == "cold_start_category_popularity"
    assert len(data["recommendations"]) == 2
    assert "Audio" in data["recommendations"][0]["explanation"]


def test_empty_catalog_safe_response():
    res = client.post("/recommendations", json={"catalog": [], "interactions": []})
    assert res.status_code == 200
    assert res.json()["strategy"] == "empty_catalog"
    assert res.json()["recommendations"] == []
