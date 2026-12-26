from fastapi import FastAPI
from pathlib import Path
import joblib
from pydantic import BaseModel, Field
import pandas as pd
import shap

app = FastAPI(title="ShipGuard API")

# model loading

model_path = Path(__file__).resolve().parent / \
    "Model" / "shipguard_model.joblib"

bundle = joblib.load(model_path)

model = bundle["model"]
threshold = bundle["threshold"]
features = bundle["features"]

# recreating same explainer in colab

preprocessor = model.named_steps["preprocessor"]
classifier = model.named_steps["classifier"]

explainer = shap.LinearExplainer(
    classifier,
    bundle["shap_background"]
)

shap_feature_names = bundle["shap_feature_names"]


@app.get("/")
@app.get("/api/health")
def home():
    return {
        "message": "Welcome to ShipGuard API",
        "model_loaded": True
    }


class OrderInput(BaseModel):
    promised_delivery_days: int = Field(ge=0)
    purchase_day_of_week: int = Field(ge=0, le=6)
    purchase_month: int = Field(ge=1, le=12)
    purchase_hour: int = Field(ge=0, le=23)

    total_price: float = Field(ge=0)
    total_freight: float = Field(ge=0)
    item_count: int = Field(ge=1)
    seller_count: int = Field(ge=1)

    avg_distance_km: float | None = Field(default=None, ge=0)
    max_distance_km: float | None = Field(default=None, ge=0)
    min_distance_km: float | None = Field(default=None, ge=0)

    total_weight_g: float | None = Field(default=None, ge=0)
    total_volume_cm3: float | None = Field(default=None, ge=0)
    max_weight_g: float | None = Field(default=None, ge=0)

    unique_products: int = Field(ge=1)
    customer_state: str = Field(pattern="^[A-Z]{2}$")


def explain_order(input_data):

    transformed = preprocessor.transform(input_data)

    shap_values = explainer(transformed).values[0]

    contributions = {}

    for name, value in zip(shap_feature_names, shap_values):

        if name.startswith("cat__customer_state_"):
            name = "customer_state"
        else:
            name = name.removeprefix("num__")

        contributions[name] = (
            contributions.get(name, 0) + float(value)
        )

    top_factors = sorted(
        contributions.items(),
        key=lambda x: abs(x[1]),
        reverse=True
    )[:5]

    return [
        {
            "feature": name,
            "contribution": round(value, 4),
            "direction": "Increases risk" if value > 0 else "Decreases risk" if value < 0 else "Neutral"
        }
        for name, value in top_factors
    ]


@app.post("/predict")
@app.post("/api/predict")
def predict(order: OrderInput):

    input_data = pd.DataFrame(
        [order.model_dump()],
        columns=features
    )

    for column in features:
        if column != "customer_state":
            input_data[column] = input_data[column].astype(float)

    risk_score = float(
        model.predict_proba(input_data)[0][1]
    )

    flagged = risk_score >= threshold

    explanation = explain_order(input_data)

    return {
        "risk_score": round(risk_score, 6),
        "threshold": threshold,
        "flagged": flagged,
        "status": "High Risk" if flagged else "Not Flagged",
        "explanation": explanation
    }
