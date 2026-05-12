import base58, json
key_b58 = '3r2qyRY1bxao2VcsDLASGHJ3HKddchKzeBNpXSpPepVUD3RNB9V8bZpwuvMx4Z9fS3jLew5VBKsAqRRarGfUJUrm'
raw = base58.b58decode(key_b58)
print(f"length: {len(raw)}")
print(json.dumps(list(raw)))
