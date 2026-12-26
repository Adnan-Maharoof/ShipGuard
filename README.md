# ShipGuard

[![Live Demo](https://img.shields.io/badge/Live_Demo-ShipGuard-FF6B00?style=for-the-badge&logo=vercel)](https://ship-guard-tau.vercel.app/)

[Live Dashboard](https://ship-guard-tau.vercel.app/) |
[API Documentation](https://ship-guard-tau.vercel.app/docs)

**Which orders should a dispatch team review before shipment?** ShipGuard scores the risk of a late delivery, highlights the five factors that most influenced the score, and suggests a next step for a human reviewer.

[Training notebook](notebook/01_data_understanding.ipynb) · [FastAPI service](main.py) · [Dashboard](frontend/) · [Run locally](#run-locally)

![ShipGuard showing a 29.8% risk score against a 13.03% review threshold, with promised delivery days and customer state as the top SHAP drivers](docs/risk.webp)

The sample order has a 15-day delivery window and a destination in Rio de Janeiro state. Its score of **29.8%** crosses the **13.03%** review threshold. A dispatcher could check whether the seller is ready for pickup before paying for expedited handling.

## What the model caught

On the latest 14,471 orders in the test set, ShipGuard flagged **2,182** orders for review. Of those, **159** arrived late. That translates to roughly **one late order per 14 reviews**, compared with one per 23 orders across the full test set.

| Actual outcome | Flagged | Not flagged |
| -------------- | ------: | ----------: |
| Late           |     159 |         461 |
| On time        |   2,023 |      11,828 |

The model detected **25.65%** of late deliveries, with **7.29% precision**. The large number of false alerts makes the cost of each review important. The current model is a prototype for exploring prioritization. Automatic expediting would require stronger evidence of benefit.

| Test metric                                     | Result |
| ----------------------------------------------- | -----: |
| Average precision                               | 0.0808 |
| Late-class prevalence (random ranking baseline) | 0.0428 |
| ROC-AUC                                         | 0.6681 |
| F1 for late deliveries                          | 0.1135 |
| Brier score                                     | 0.0431 |
| Accuracy                                        | 82.83% |

An always-on-time classifier would reach 95.72% accuracy and miss every delay. This is why the project emphasizes ranking quality, precision, and recall.

## Run locally

Use Python 3.13 and the included [model bundle](Model/shipguard_model.joblib). The bundle contains the fitted preprocessing pipeline, classifier, feature names, decision threshold, and SHAP background sample. Only load joblib files from trusted sources. The original CSVs are optional for inference.

From the repository root in Windows PowerShell, start the API in one terminal.

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

In a second terminal, also from the repository root, start the dashboard.

```powershell
.\.venv\Scripts\python.exe frontend/serve.py
```

Open [ShipGuard](http://127.0.0.1:5174/), choose **Assess order**, keep the **Standard** example, and select **Analyze delivery risk**. With the included model, the expected score is 0.297618, displayed as 29.8%. The [interactive API docs](http://127.0.0.1:8000/docs) let you test the same request directly.

## How a prediction works

1. The HTML, CSS and JavaScript dashboard collects 16 order-level features. Its local Python server forwards requests to FastAPI.
2. FastAPI validates the input with Pydantic and passes it to the same scikit-learn pipeline used during training.
3. Logistic regression produces a score. The API compares the unrounded score with the saved threshold and returns the flag.
4. SHAP explains the score in log-odds units. The API combines the one-hot state columns into a single customer-state contribution and returns the five largest contributions by absolute value.

The dashboard uses the flag to suggest a review action. SHAP explains the model's reasoning. It cannot tell us whether changing a specific feature would prevent a delay.

### Example API request

Send this JSON to **POST /predict**. Weekdays start at Monday = 0. Prices are in Brazilian reais.

```json
{
  "promised_delivery_days": 15,
  "purchase_day_of_week": 0,
  "purchase_month": 7,
  "purchase_hour": 14,
  "total_price": 250,
  "total_freight": 45,
  "item_count": 1,
  "seller_count": 1,
  "avg_distance_km": 1200,
  "max_distance_km": 1200,
  "min_distance_km": 1200,
  "total_weight_g": 2500,
  "total_volume_cm3": 8000,
  "max_weight_g": 2500,
  "unique_products": 1,
  "customer_state": "RJ"
}
```

The response includes `risk_score`, `threshold`, `flagged`, `status` and `explanation`. **GET /** reports whether the model is loaded.

## Data and feature engineering

The [Olist Brazilian E-Commerce dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) contains 99,441 orders. Filtering to delivered orders with an observed delivery date leaves **96,470 orders**, including **6,534 late deliveries (6.77%)**.

An order is late when its actual delivery **calendar date** falls after the promised date. Comparing calendar dates prevents a delivery on the promised afternoon from being marked late because the estimate was stored at midnight.

The notebook joins orders, customers, order items, sellers, products and geolocation. It aggregates item-level data before modeling so each order contributes one row.

| Feature group | Inputs                                                                    |
| ------------- | ------------------------------------------------------------------------- |
| Timing        | Promised days, purchase weekday, month and hour                           |
| Order         | Total price, freight, item count, seller count and distinct products      |
| Geography     | Customer state and mean, maximum and minimum seller-to-customer distances |
| Parcel        | Total weight, total volume and heaviest item                              |

ZIP-prefix coordinates approximate geographic distance. Actual road routes may differ. The pipeline imputes missing numerical inputs with training medians, standardizes numerical features and one-hot encodes the customer state. Actual delivery and carrier handoff timestamps are excluded from prediction inputs.

## Model selection

Orders were sorted by purchase time, with boundaries at the 70th and 85th percentiles. Training and validation only included orders delivered before the next period began. This kept future outcomes out of earlier decisions and excluded 5,029 orders crossing those boundaries. The exclusion can underrepresent slower deliveries near a cutoff.

| Split      | Orders | Late rate |
| ---------- | -----: | --------: |
| Training   | 64,429 |     6.81% |
| Validation | 12,541 |     4.28% |
| Test       | 14,471 |     4.28% |

| Candidate                     | Validation average precision |
| ----------------------------- | ---------------------------: |
| Decision tree                 |                       0.0565 |
| Random forest                 |                       0.1157 |
| Logistic regression           |                       0.1183 |
| **Tuned logistic regression** |                   **0.1232** |

The tuning search compared four regularization settings and two class-weight options. The best validation average precision came from `C=0.01` and `class_weight=None`. Maximizing validation F1 selected a threshold of 0.1303. F1 fell from 0.2110 on validation to 0.1135 on test. Future evaluation should check performance across multiple time windows and compare thresholds under a fixed review budget.

## Business impact and limitations

The impact simulator uses the observed test-set counts and user-supplied assumptions.

```text
Expected delays prevented = 159 × assumed intervention success rate
Estimated net value = expected delays prevented × value per prevention
                      − 2,182 × review cost per flagged order
```

At a hypothetical 30% success rate, R$100 per prevented delay and R$1 per review, expected net value is R$2,588 before additional intervention costs. No intervention was tested on real shipments.

- The training population covers completed deliveries. Cancellations and undelivered orders require separate evaluation.
- Treat the score as a ranking signal until calibration has been validated on newer data.
- The overview and model insights show historical snapshots. Prediction history clears on refresh and can be exported as CSV.
- The dashboard server is intended for local development. Public hosting requires a deployment configuration.

## Reproduce the analysis

Download the six Olist tables listed above and open the [notebook](notebook/01_data_understanding.ipynb) in Google Colab. Mount Google Drive if needed, then update the CSV and joblib paths to your own folder before running the cells in order. The [requirements file](requirements.txt) covers the inference service. Notebook visualization tools may require additional installation outside Colab.

The raw CSV files are excluded from Git. Review the dataset terms before redistributing derived artifacts, including the SHAP background sample.

## Dataset License and Attribution

This project uses the Brazilian E-Commerce Public Dataset
by Olist.

- Dataset: [Olist Brazilian E-Commerce](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
- Provider: Olist
- License: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

The dataset has been cleaned, aggregated and transformed
for feature engineering, machine learning and visualization.

Dataset-derived material shared in this repository is
provided under CC BY-NC-SA 4.0.

ShipGuard is an independent, non-commercial educational
and portfolio project. It is not affiliated with or
endorsed by Olist.
