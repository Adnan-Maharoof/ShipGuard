Keep this edition separate from the original. Extract into a new folder and double-click frontend/Open-ShipGuard.cmd while your original API is running. Both dashboards can run at once.

# ShipGuard Ember dashboard

This frontend uses your existing FastAPI service, including the trained scikit-learn pipeline and SHAP explanations. No Node.js packages or extra Python packages are required.

## Run locally
1. Extract the ZIP so the folder named frontend is directly inside Project (SHIPGUARD), alongside main.py.
2. In VS Code, keep the backend running on port 8000:
   python -m uvicorn main:app --reload
3. Open a new terminal in the same project and run:
   python frontend/serve.py
4. Open http://127.0.0.1:5174 in Chrome and select Assess order, then Analyze delivery risk.

The existing backend should be started with the project's Python 3.13 virtual environment. The frontend server uses only Python's standard library.

## What is included?
- Dashboard with animated risk display and SHAP feature contributions.
- All 16 model inputs and three illustrative example orders.
- Session-only prediction history and CSV export.
- Test-set model performance and an interactive scenario calculator.
- Local reverse proxy (port 5174) to FastAPI (port 8000). No changes to main.py or the trained model.

## Notes
The prediction score is not a guaranteed or calibrated likelihood; the selected decision threshold is 0.13029932488711282. SHAP contributions are in log-odds units and do not establish causality. The impact simulator uses hypothetical intervention effectiveness and review costs; it is not observed financial savings. Test metrics in the dashboard are a fixed snapshot and should be updated if the model is retrained.

The local server is for development, not public deployment. Keep both terminals running. If the port is already in use, stop the existing dashboard server first.

You can also double-click Open-ShipGuard.cmd with the backend running. The overview contains historical counts by month and state from the original CSVs. Refreshing the page clears predictions.
