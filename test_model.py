import joblib

bundle = joblib.load("Model/shipguard_model.joblib")

model = bundle["model"]
threshold = bundle["threshold"]
features = bundle["features"]

print("Model loaded successfully!")
print("Threshold:", threshold)
print("Number of features:", len(features))
print("Features:", features)
