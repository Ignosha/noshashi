# Payment clients

These are source clients for the [v1 endpoint](../../docs/openapi.yaml). Never map a timeout, malformed response or HTTP error to permission to pay. Check the verdict and evidence freshness under your own payment policy. No client submits transactions or automatically retries a POST.

Use a Stablecoin Desk key in server processes only. TypeScript requires Node 20 or later with fetch. Python requires 3.10 or later and the standard library. Supply amounts as decimal strings.

```ts
import {verifyPayment} from "./client"
const result = await verifyPayment(payment, process.env.NOSHASHI_KEY!)
```

```python
from noshashi import Payment, verify_payment
import os
result = verify_payment(Payment(**request_fields), os.environ["NOSHASHI_KEY"])
```

The mobile samples require a trusted HTTPS backend that authenticates users with short-lived tokens, injects the service key upstream and returns the unchanged JSON response. Set the endpoint in trusted configuration. Never accept an endpoint from a deep link. Swift uses Foundation and structured concurrency on iOS 15 or macOS 12 and later. Kotlin requires the Kotlin serialization compiler plugin and kotlinx-serialization-json. Call it on a background IO dispatcher.

```swift
let result = try await verifyPayment(payment, endpoint: backendURL, token: userToken)
```

```kotlin
val result = verifyPayment(payment, backendUrl, userToken)
```

Run Python checks with `python3 -B packages/payment-clients/test_client.py` from the repository root. Vitest exercises the TypeScript client. Build native samples against the target app toolchains before distribution.
