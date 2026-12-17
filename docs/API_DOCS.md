# CareerSync Backend API & Flutter Integration Guide

> **Base URL (Local):** `http://localhost:5000/api/v1`
> **Base URL (Vercel):** `https://<your-project>.vercel.app/api/v1` (see [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md))
> **API Prefix:** `/api/v1`
> **Content-Type:** `application/json`

This document covers all CareerSync backend endpoints, response formats, error codes, and Flutter integration patterns for **Email OTP**, **Phone OTP**, **Google Sign-In**, **Account Linking**, **Session Persistence**, **Token Rotation**, and **Student Onboarding**.

---

## Table of Contents

1. [Quick Start & Environment Notes (Flutter)](#1-quick-start--environment-notes-flutter)
2. [Response Format, Headers & Error Handling](#2-response-format-headers--error-handling)
3. [Flutter Auth & Session Architecture](#3-flutter-auth--session-architecture)
   - [Persisting Session Securely](#31-persisting-session-securely)
   - [Concurrency-Safe Token Refresh Interceptor (Dio)](#32-concurrency-safe-token-refresh-interceptor-dio)
   - [App Startup Routing (Auth + Onboarding Gate)](#33-app-startup-routing-auth--onboarding-gate)
   - [Email OTP Login in Flutter](#34-email-otp-login-in-flutter)
   - [Phone OTP Login in Flutter](#35-phone-otp-login-in-flutter)
   - [Google Sign-In in Flutter (`google_sign_in`)](#36-google-sign-in-in-flutter-google_sign_in)
   - [Linking Email / Phone / Google to an Existing Account](#37-linking-email--phone--google-to-an-existing-account)
   - [Logout Flow](#38-logout-flow)
4. [API Reference](#4-api-reference)
   - [Health](#41-health)
   - [Authentication](#42-authentication)
   - [Students & Onboarding](#43-students--onboarding)
5. [Error Code Reference](#5-error-code-reference)
6. [Importing into Postman](#6-importing-into-postman)

---

## 1. Quick Start & Environment Notes (Flutter)

- **Local Development Base URLs:**
  - **Android Emulator:** `http://10.0.2.2:5000/api/v1`
  - **iOS Simulator / macOS / Web:** `http://localhost:5000/api/v1`
  - **Physical Device (same Wi-Fi):** `http://<YOUR_LOCAL_LAN_IP>:5000/api/v1` (ensure `CLIENT_URL` on backend allows the origin if calling from Web)
- **Development OTP Behavior:**
  - When SMTP (`EMAIL_HOST`) or SMS (`SMS_PROVIDER_API_KEY` + `SMS_PROVIDER_URL`) credentials are not configured in `NODE_ENV=development`, the backend logs the generated 6-digit OTP to the server terminal (`Development Email OTP generated` / `Development SMS OTP generated`) and **never** returns raw OTPs in HTTP responses.

---

## 2. Response Format, Headers & Error Handling

### Standard Headers

- **Request Headers:**
  - `Content-Type: application/json`
  - `Authorization: Bearer <accessToken>` _(for protected endpoints or authenticated account linking)_
  - `X-Request-Id: <uuid>` _(optional; backend generates one if omitted and echoes `X-Request-Id` on every response)_
- **Rate Limit Headers:**
  - Standard draft-8 `RateLimit` headers on rate-limited endpoints
  - `Retry-After: <seconds>` on `429 TOO_MANY_REQUESTS` responses (for example, OTP resend cooldown)

### Success Envelope

```json
{
  "success": true,
  "message": "Human-readable status message",
  "data": {}
}
```

### Error Envelope

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      {
        "field": "body.classLevel",
        "message": "Class level must be between 1 and 12"
      }
    ]
  }
}
```

> `details` is included on `VALIDATION_ERROR` responses and omitted for non-field errors.

### Data Models Returned by the API

#### `SanitizedUser`

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "aarav@example.com",
  "phone": "+919876543210",
  "role": "STUDENT",
  "isActive": true,
  "emailVerified": true,
  "phoneVerified": false,
  "googleLinked": true,
  "createdAt": "2026-12-18T00:00:00.000Z",
  "updatedAt": "2026-12-18T00:00:00.000Z"
}
```

#### `TokenPair`

```json
{
  "accessToken": "<short-lived-jwt>",
  "refreshToken": "<rotating-refresh-jwt>",
  "tokenType": "Bearer",
  "expiresIn": "15m"
}
```

#### `StudentProfile`

```json
{
  "id": "8e4c4f9b-1111-4444-8888-222233334444",
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "fullName": "Aarav Sharma",
  "dateOfBirth": "2010-05-15",
  "age": 16,
  "classLevel": 10,
  "schoolName": "Delhi Public School",
  "board": "CBSE",
  "schoolCity": "New Delhi",
  "schoolState": "Delhi",
  "preferredLanguage": "English",
  "profileImageUrl": "https://cdn.example.com/avatar.png",
  "academicInterests": ["Mathematics", "Computer Science"],
  "careerInterests": ["Software Engineering"],
  "onboardingCompleted": true,
  "createdAt": "2026-12-18T00:05:00.000Z",
  "updatedAt": "2026-12-18T00:05:00.000Z"
}
```

> `age` is calculated dynamically by the backend from `dateOfBirth` (`YYYY-MM-DD`) and is never persisted as a separate database column.

---

## 3. Flutter Auth & Session Architecture

Recommended Flutter packages:

- `dio` — HTTP client with interceptors
- `flutter_secure_storage` — encrypted keychain/keystore storage for tokens
- `google_sign_in` — native Google OAuth sign-in returning an OIDC `idToken`

### 3.1 Persisting Session Securely

**Do not** store `accessToken` or `refreshToken` in `SharedPreferences`. Persist both in `FlutterSecureStorage`:

```dart
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class TokenStorage {
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  static const _accessTokenKey = 'careersync_access_token';
  static const _refreshTokenKey = 'careersync_refresh_token';
  static const _userKey = 'careersync_user';

  Future<void> saveSession({
    required String accessToken,
    required String refreshToken,
    Map<String, dynamic>? user,
  }) async {
    await _storage.write(key: _accessTokenKey, value: accessToken);
    await _storage.write(key: _refreshTokenKey, value: refreshToken);
    if (user != null) {
      await _storage.write(key: _userKey, value: jsonEncode(user));
    }
  }

  Future<String?> getAccessToken() => _storage.read(key: _accessTokenKey);
  Future<String?> getRefreshToken() => _storage.read(key: _refreshTokenKey);

  Future<Map<String, dynamic>?> getCachedUser() async {
    final raw = await _storage.read(key: _userKey);
    if (raw == null) return null;
    return jsonDecode(raw) as Map<String, dynamic>;
  }

  Future<void> clearSession() async {
    await _storage.delete(key: _accessTokenKey);
    await _storage.delete(key: _refreshTokenKey);
    await _storage.delete(key: _userKey);
  }
}
```

### 3.2 Concurrency-Safe Token Refresh Interceptor (Dio)

> **CRITICAL:** CareerSync uses **refresh token rotation with reuse detection**.
> Each call to `POST /api/v1/auth/refresh` invalidates the old `refreshToken` and returns a **new** `refreshToken`. If an already-rotated `refreshToken` is ever sent again, the backend revokes the **entire token family** (`401 TOKEN_REVOKED`) for security.
> Therefore, your HTTP client **must** serialize/deduplicate concurrent refresh calls (using a `Completer` lock or `QueuedInterceptor`) and immediately persist the rotated `refreshToken`.

```dart
import 'dart:async';
import 'package:dio/dio.dart';

class AuthInterceptor extends QueuedInterceptor {
  AuthInterceptor({
    required this.dio,
    required this.refreshDio, // separate Dio instance without this interceptor
    required this.tokenStorage,
    required this.onSessionExpired,
  });

  final Dio dio;
  final Dio refreshDio;
  final TokenStorage tokenStorage;
  final Future<void> Function() onSessionExpired;

  Completer<String?>? _refreshCompleter;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final skipAuth = options.extra['skipAuth'] == true;
    if (!skipAuth) {
      final token = await tokenStorage.getAccessToken();
      if (token != null && token.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer $token';
      }
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final statusCode = err.response?.statusCode;
    final errorCode = err.response?.data?['error']?['code'];
    final isRetried = err.requestOptions.extra['_retried'] == true;
    final isAuthEndpoint = err.requestOptions.path.contains('/auth/refresh') ||
        err.requestOptions.path.contains('/auth/logout');

    if (statusCode != 401 || isRetried || isAuthEndpoint) {
      handler.next(err);
      return;
    }

    // Only refresh when the access token expired or failed access check
    if (errorCode != 'TOKEN_EXPIRED' &&
        errorCode != 'MISSING_TOKEN' &&
        errorCode != 'INVALID_TOKEN') {
      handler.next(err);
      return;
    }

    final newAccessToken = await _refreshAccessToken();
    if (newAccessToken == null) {
      handler.next(err);
      return;
    }

    try {
      final retryOptions = err.requestOptions;
      retryOptions.headers['Authorization'] = 'Bearer $newAccessToken';
      retryOptions.extra['_retried'] = true;

      final response = await dio.fetch(retryOptions);
      handler.resolve(response);
    } on DioException catch (retryErr) {
      handler.next(retryErr);
    }
  }

  Future<String?> _refreshAccessToken() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }

    _refreshCompleter = Completer<String?>();

    try {
      final refreshToken = await tokenStorage.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        await tokenStorage.clearSession();
        await onSessionExpired();
        _refreshCompleter!.complete(null);
        return null;
      }

      final response = await refreshDio.post(
        '/auth/refresh',
        data: {'refreshToken': refreshToken},
      );

      final data = response.data['data'] as Map<String, dynamic>;
      final tokens = data['tokens'] as Map<String, dynamic>;
      final user = data['user'] as Map<String, dynamic>;

      final newAccess = tokens['accessToken'] as String;
      final newRefresh = tokens['refreshToken'] as String;

      await tokenStorage.saveSession(
        accessToken: newAccess,
        refreshToken: newRefresh,
        user: user,
      );

      _refreshCompleter!.complete(newAccess);
      return newAccess;
    } catch (_) {
      await tokenStorage.clearSession();
      await onSessionExpired();
      _refreshCompleter!.complete(null);
      return null;
    } finally {
      _refreshCompleter = null;
    }
  }
}
```

### 3.3 App Startup Routing (Auth + Onboarding Gate)

On app launch (Splash Screen):

1. Check `tokenStorage.getRefreshToken()`.
   - If `null` -> navigate to **Login Screen**.
2. Call `GET /api/v1/students/onboarding-status` (the `AuthInterceptor` attaches `accessToken` and automatically refreshes via `/auth/refresh` if `accessToken` expired while the app was closed).
3. Inspect response `data`:
   - If request fails with `401` (refresh failed/revoked) -> navigate to **Login Screen**.
   - If `onboardingCompleted == false` -> navigate to **Student Onboarding Screen** (collect `fullName`, `dateOfBirth`, `classLevel`, `schoolName`, plus optional fields).
   - If `onboardingCompleted == true` -> navigate to **Home / Dashboard**.

### 3.4 Email OTP Login in Flutter

1. Validate email format locally and trim whitespace.
2. Call `POST /api/v1/auth/email/send-otp` with `{ "email": email }`.
   - On `200`, read `data.resendAfterSeconds` (default `60`) and start a countdown timer before allowing resend.
   - On `429 TOO_MANY_REQUESTS`, read `Retry-After` header (or `error.message`) and sync the countdown timer.
3. Navigate to OTP input screen (6 numeric digits).
4. Call `POST /api/v1/auth/email/verify-otp` with `{ "email": email, "otp": otp }`.
   - On `201` (new user) or `200` (existing user), persist `tokens.accessToken`, `tokens.refreshToken`, and `user` in `TokenStorage`.
   - On `401 INVALID_OTP`, prompt user to re-enter; note that 5 failed attempts invalidate the active OTP and require requesting a new one.
5. Check `GET /api/v1/students/onboarding-status` (or route straight to Onboarding if `isNewUser == true`, then verify onboarding status) and navigate accordingly.

### 3.5 Phone OTP Login in Flutter

1. Collect country dial code + phone number and format strictly in **E.164** format (`+<countryCode><subscriberNumber>`, e.g. `+919876543210`).
2. Call `POST /api/v1/auth/phone/send-otp` with `{ "phone": e164Phone }`.
   - Use `data.resendAfterSeconds` for the resend cooldown timer.
   - Handle `400 VALIDATION_ERROR` if phone is not valid E.164.
3. Call `POST /api/v1/auth/phone/verify-otp` with `{ "phone": e164Phone, "otp": otp }`.
4. Save `accessToken`, `refreshToken`, and `user` into `TokenStorage`, then check `/students/onboarding-status`.

### 3.6 Google Sign-In in Flutter (`google_sign_in`)

> **Important Configuration Detail:**
> Configure `GoogleSignIn` with your **Web OAuth 2.0 Client ID** as `serverClientId` (the exact same value as `GOOGLE_CLIENT_ID` in the backend `.env`). On Android/iOS, omitting `serverClientId` either returns `idToken == null` or issues a token whose `aud` claim does not match the backend's `GOOGLE_CLIENT_ID`.

```dart
import 'package:google_sign_in/google_sign_in.dart';

class GoogleAuthHelper {
  final GoogleSignIn _googleSignIn = GoogleSignIn(
    scopes: ['email', 'profile'],
    // Must match backend GOOGLE_CLIENT_ID (Web OAuth Client ID from Google Cloud Console)
    serverClientId: const String.fromEnvironment('GOOGLE_WEB_CLIENT_ID'),
  );

  Future<String?> getGoogleIdToken() async {
    // Optional: signOut() first if you want the account chooser to always appear
    final account = await _googleSignIn.signIn();
    if (account == null) {
      return null; // User cancelled the Google sign-in sheet
    }

    final auth = await account.authentication;
    return auth.idToken;
  }

  Future<void> signOutGoogle() => _googleSignIn.signOut();
}
```

Then send the `idToken` to the backend:

```dart
final idToken = await googleAuthHelper.getGoogleIdToken();
if (idToken == null) return; // User cancelled

final response = await dio.post(
  '/auth/google',
  data: {'idToken': idToken},
  options: Options(extra: {'skipAuth': true}), // omit if linking to logged-in user
);

final data = response.data['data'] as Map<String, dynamic>;
await tokenStorage.saveSession(
  accessToken: data['tokens']['accessToken'] as String,
  refreshToken: data['tokens']['refreshToken'] as String,
  user: data['user'] as Map<String, dynamic>,
);
```

**Backend Google behavior to know:**

- If the Google `sub` (`googleId`) already exists -> signs into that account (`200`).
- If `googleId` is new, Google's email is verified (`email_verified == true`), and a CareerSync account already exists with that verified email -> links Google automatically and signs in (`200`).
- Otherwise -> creates a new `STUDENT` account (`201`, `isNewUser: true`).

### 3.7 Linking Email / Phone / Google to an Existing Account

All 3 auth methods support linking onto the **currently signed-in** account using the **exact same endpoints** — simply include the user's `Authorization: Bearer <accessToken>` header:

- **Link Email:** Call `POST /api/v1/auth/email/send-otp` + `POST /api/v1/auth/email/verify-otp` **with** `Authorization: Bearer <accessToken>`.
- **Link Phone:** Call `POST /api/v1/auth/phone/send-otp` + `POST /api/v1/auth/phone/verify-otp` **with** `Authorization: Bearer <accessToken>`.
- **Link Google:** Call `POST /api/v1/auth/google` **with** `Authorization: Bearer <accessToken>`.

> **Important:** Save the newly returned `accessToken` and `refreshToken` after linking, and handle `409` conflicts (`EMAIL_ALREADY_LINKED`, `PHONE_ALREADY_LINKED`, `GOOGLE_ALREADY_LINKED`) by telling the user that credential is already attached to another account.
> Do **not** send an expired/invalid `Authorization` header during an unauthenticated login, because sending an invalid `Authorization` header on those endpoints intentionally returns `401` rather than falling back to anonymous signup.

### 3.8 Logout Flow

```dart
Future<void> logout({bool allSessions = false}) async {
  try {
    final refreshToken = await tokenStorage.getRefreshToken();
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await dio.post(
        '/auth/logout',
        data: {
          'refreshToken': refreshToken,
          'allSessions': allSessions,
        },
        options: Options(extra: {'skipAuth': true}),
      );
    }
  } finally {
    await tokenStorage.clearSession();
    await googleAuthHelper.signOutGoogle();
  }
}
```

---

## 4. API Reference

### 4.1 Health

#### `GET /api/v1/health`

Checks API availability and PostgreSQL connectivity.

- **Auth:** Public

**Response `200 OK`:**

```json
{
  "success": true,
  "message": "Service is healthy",
  "data": {
    "status": "ok",
    "database": "connected",
    "timestamp": "2026-12-18T00:00:00.000Z"
  }
}
```

**Response `503 Service Unavailable`:**

```json
{
  "success": false,
  "message": "Service degraded: database unreachable",
  "data": {
    "status": "degraded",
    "database": "disconnected",
    "timestamp": "2026-12-18T00:00:00.000Z"
  }
}
```

---

### 4.2 Authentication

#### `POST /api/v1/auth/email/send-otp`

Generates a 6-digit OTP, stores its salted HMAC-SHA256 hash, and sends it via email.

- **Auth:** Optional (`Authorization: Bearer <accessToken>` when linking email to an existing account)
- **Rate limits:** IP rate limit + per-email cooldown (`60s` default) + per-email sliding window (`5` requests / `15m` default)

**Request Body:**

```json
{
  "email": "student@example.com"
}
```

| Field   | Type     | Required | Rules                                            |
| ------- | -------- | -------- | ------------------------------------------------ |
| `email` | `string` | Yes      | Valid email, trimmed & lowercased, max 254 chars |

**Response `200 OK`:**

```json
{
  "success": true,
  "message": "OTP sent to email address",
  "data": {
    "channel": "EMAIL",
    "target": "st***@example.com",
    "expiresInSeconds": 300,
    "resendAfterSeconds": 60
  }
}
```

---

#### `POST /api/v1/auth/email/verify-otp`

Verifies the email OTP, creates/finds/links the `STUDENT` account, and issues access + refresh tokens.

- **Auth:** Optional (`Authorization: Bearer <accessToken>` when linking email to the signed-in account)

**Request Body:**

```json
{
  "email": "student@example.com",
  "otp": "482910"
}
```

| Field   | Type     | Required | Rules                                |
| ------- | -------- | -------- | ------------------------------------ |
| `email` | `string` | Yes      | Valid email, trimmed & lowercased    |
| `otp`   | `string` | Yes      | Exactly 6 numeric digits (`^\d{6}$`) |

**Response `201 Created` (new account) / `200 OK` (existing account or linked):**

```json
{
  "success": true,
  "message": "Account created and authenticated successfully",
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "student@example.com",
      "phone": null,
      "role": "STUDENT",
      "isActive": true,
      "emailVerified": true,
      "phoneVerified": false,
      "googleLinked": false,
      "createdAt": "2026-12-18T00:00:00.000Z",
      "updatedAt": "2026-12-18T00:00:00.000Z"
    },
    "tokens": {
      "accessToken": "<jwt>",
      "refreshToken": "<jwt>",
      "tokenType": "Bearer",
      "expiresIn": "15m"
    },
    "isNewUser": true
  }
}
```

---

#### `POST /api/v1/auth/phone/send-otp`

Generates a 6-digit OTP and dispatches it via SMS.

- **Auth:** Optional (`Authorization: Bearer <accessToken>` when linking phone to an existing account)
- **Rate limits:** IP rate limit + per-phone cooldown (`60s` default) + per-phone sliding window (`5` requests / `15m` default)

**Request Body:**

```json
{
  "phone": "+919876543210"
}
```

| Field   | Type     | Required | Rules                                                                                  |
| ------- | -------- | -------- | -------------------------------------------------------------------------------------- |
| `phone` | `string` | Yes      | Valid E.164 format (`^\+[1-9]\d{7,14}$`; spaces, dashes, and parentheses are stripped) |

**Response `200 OK`:**

```json
{
  "success": true,
  "message": "OTP sent to phone number",
  "data": {
    "channel": "PHONE",
    "target": "+91****210",
    "expiresInSeconds": 300,
    "resendAfterSeconds": 60
  }
}
```

---

#### `POST /api/v1/auth/phone/verify-otp`

Verifies the phone OTP, creates/finds/links the `STUDENT` account, and issues access + refresh tokens.

- **Auth:** Optional (`Authorization: Bearer <accessToken>` when linking phone to the signed-in account)

**Request Body:**

```json
{
  "phone": "+919876543210",
  "otp": "482910"
}
```

**Response `201 Created` (new account) / `200 OK` (existing account or linked):**

Same payload structure as `POST /api/v1/auth/email/verify-otp`.

---

#### `POST /api/v1/auth/google`

Verifies a Google OAuth 2.0 ID token (`signature`, `iss`, `aud`, `exp`) and signs in, registers, or links Google to the user's account.

- **Auth:** Optional (`Authorization: Bearer <accessToken>` when linking Google to the signed-in account)

**Request Body:**

```json
{
  "idToken": "eyJhbGciOiJSUzI1NiIsImtpZCI6..."
}
```

**Response `201 Created` (new account) / `200 OK` (existing account or linked):**

Same payload structure as `POST /api/v1/auth/email/verify-otp`, with `"googleLinked": true`.

---

#### `POST /api/v1/auth/refresh`

Rotates the refresh token and issues a new access + refresh token pair.

- **Auth:** Public (validated via `refreshToken` JWT signature + database hash check)

**Request Body:**

```json
{
  "refreshToken": "<current-refresh-token>"
}
```

**Response `200 OK`:**

```json
{
  "success": true,
  "message": "Tokens refreshed successfully",
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "student@example.com",
      "phone": null,
      "role": "STUDENT",
      "isActive": true,
      "emailVerified": true,
      "phoneVerified": false,
      "googleLinked": false,
      "createdAt": "2026-12-18T00:00:00.000Z",
      "updatedAt": "2026-12-18T00:00:00.000Z"
    },
    "tokens": {
      "accessToken": "<new-access-jwt>",
      "refreshToken": "<new-refresh-jwt>",
      "tokenType": "Bearer",
      "expiresIn": "15m"
    },
    "isNewUser": false
  }
}
```

---

#### `POST /api/v1/auth/logout`

Revokes the refresh token's session family (or all active sessions for that user).

- **Auth:** Public (validated via `refreshToken` signature ignoring expiration)

**Request Body:**

```json
{
  "refreshToken": "<current-refresh-token>",
  "allSessions": false
}
```

| Field          | Type      | Required | Default | Description                                         |
| -------------- | --------- | -------- | ------- | --------------------------------------------------- |
| `refreshToken` | `string`  | Yes      | —       | Refresh token of the session to revoke              |
| `allSessions`  | `boolean` | No       | `false` | If `true`, revokes all active sessions for the user |

**Response `200 OK`:**

```json
{
  "success": true,
  "message": "Logged out successfully",
  "data": {
    "loggedOut": true
  }
}
```

---

### 4.3 Students & Onboarding

All `/api/v1/students/*` endpoints require `Authorization: Bearer <accessToken>`. Passing a refresh token as a Bearer token is rejected with `401 INVALID_TOKEN`.

#### `GET /api/v1/students/onboarding-status`

Returns whether the authenticated student has completed onboarding.

- **Auth:** Required (`Bearer <accessToken>`)

**Response `200 OK` (Before profile creation):**

```json
{
  "success": true,
  "message": "Onboarding status fetched successfully",
  "data": {
    "onboardingCompleted": false,
    "profileExists": false,
    "missingRequiredFields": ["fullName", "dateOfBirth", "classLevel", "schoolName"]
  }
}
```

**Response `200 OK` (After profile creation):**

```json
{
  "success": true,
  "message": "Onboarding status fetched successfully",
  "data": {
    "onboardingCompleted": true,
    "profileExists": true,
    "missingRequiredFields": []
  }
}
```

---

#### `POST /api/v1/students/profile`

Creates the authenticated student's profile and marks `onboardingCompleted: true`. Can be completed with **only the 4 required fields**.

- **Auth:** Required (`Bearer <accessToken>`)

**Request Body (Minimum Required):**

```json
{
  "fullName": "Aarav Sharma",
  "dateOfBirth": "2010-05-15",
  "classLevel": 10,
  "schoolName": "Delhi Public School"
}
```

**Request Body (All Fields):**

```json
{
  "fullName": "Aarav Sharma",
  "dateOfBirth": "2010-05-15",
  "classLevel": 10,
  "schoolName": "Delhi Public School",
  "board": "CBSE",
  "schoolCity": "New Delhi",
  "schoolState": "Delhi",
  "preferredLanguage": "English",
  "profileImageUrl": "https://cdn.example.com/avatar.png",
  "academicInterests": ["Mathematics", "Computer Science"],
  "careerInterests": ["Software Engineering", "Data Science"]
}
```

**Field Validation Rules:**

| Field               | Type             | Required | Rules                                                          |
| ------------------- | ---------------- | -------- | -------------------------------------------------------------- |
| `fullName`          | `string`         | Yes      | 2–150 chars (trimmed)                                          |
| `dateOfBirth`       | `string`         | Yes      | Valid past calendar date (`YYYY-MM-DD`, year >= 1920)          |
| `classLevel`        | `integer`        | Yes      | Integer `1` through `12`                                       |
| `schoolName`        | `string`         | Yes      | 2–200 chars (trimmed)                                          |
| `board`             | `string \| null` | No       | Max 100 chars                                                  |
| `schoolCity`        | `string \| null` | No       | Max 100 chars                                                  |
| `schoolState`       | `string \| null` | No       | Max 100 chars                                                  |
| `preferredLanguage` | `string \| null` | No       | Max 50 chars                                                   |
| `profileImageUrl`   | `string \| null` | No       | Valid `http://` or `https://` URL, max 500 chars               |
| `academicInterests` | `string[]`       | No       | Max 30 items, each 1–80 chars, case-insensitively deduplicated |
| `careerInterests`   | `string[]`       | No       | Max 30 items, each 1–80 chars, case-insensitively deduplicated |

**Response `201 Created`:** Returns `{ success: true, message: "Student profile created successfully", data: StudentProfile }`.
**Response `409 Conflict` (`PROFILE_ALREADY_EXISTS`):** Profile already exists for this account (use `PATCH`).

---

#### `GET /api/v1/students/profile`

Fetches the authenticated student's profile (including dynamically calculated `age`).

- **Auth:** Required (`Bearer <accessToken>`)

**Response `200 OK`:** Returns `{ success: true, message: "Student profile fetched successfully", data: StudentProfile }`.
**Response `404 Not Found` (`PROFILE_NOT_FOUND`):** Student has not created a profile yet.

---

#### `PATCH /api/v1/students/profile`

Partially updates the authenticated student's profile. At least one updatable field must be sent. Optional string fields accept `null` or `""` to clear their value.

- **Auth:** Required (`Bearer <accessToken>`)

**Request Body Example:**

```json
{
  "board": "ICSE",
  "schoolCity": "Mumbai",
  "academicInterests": ["Physics", "Robotics"],
  "preferredLanguage": null
}
```

**Response `200 OK`:** Returns `{ success: true, message: "Student profile updated successfully", data: StudentProfile }`.

---

## 5. Error Code Reference

| HTTP  | `error.code`                                                                             | Cause & Frontend Handling                                                      |
| ----- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `400` | `VALIDATION_ERROR`                                                                       | Request failed Zod validation; inspect `error.details` for field messages      |
| `400` | `INVALID_JSON`                                                                           | Malformed JSON body                                                            |
| `401` | `MISSING_TOKEN`                                                                          | Missing `Authorization: Bearer ...` header                                     |
| `401` | `INVALID_AUTH_HEADER`                                                                    | Malformed `Authorization` header (must be `Bearer <token>`)                    |
| `401` | `INVALID_TOKEN` / `TOKEN_EXPIRED`                                                        | Access token invalid or expired -> trigger `/auth/refresh`                     |
| `401` | `INVALID_OTP`                                                                            | Incorrect, expired, already used, or locked-out (5 wrong tries) OTP            |
| `401` | `INVALID_GOOGLE_TOKEN`                                                                   | Google ID token invalid, expired, or wrong `aud`/`iss`                         |
| `401` | `INVALID_REFRESH_TOKEN` / `TOKEN_REVOKED`                                                | Refresh token invalid, expired, or reused -> clear session and re-authenticate |
| `403` | `ACCOUNT_INACTIVE`                                                                       | Student account deactivated (`isActive = false`)                               |
| `404` | `ROUTE_NOT_FOUND`                                                                        | Unknown API path                                                               |
| `404` | `PROFILE_NOT_FOUND`                                                                      | Profile not created yet -> send user to Onboarding                             |
| `409` | `EMAIL_ALREADY_LINKED` / `PHONE_ALREADY_LINKED` / `GOOGLE_ALREADY_LINKED`                | Credential already belongs to another account                                  |
| `409` | `EMAIL_VERIFICATION_REQUIRED`                                                            | Existing email unverified; verify via email OTP before linking Google          |
| `409` | `PROFILE_ALREADY_EXISTS`                                                                 | Student profile already exists; use `PATCH /students/profile`                  |
| `429` | `TOO_MANY_REQUESTS`                                                                      | Cooldown or rate limit hit; check `Retry-After` header                         |
| `503` | `EMAIL_PROVIDER_UNCONFIGURED` / `SMS_PROVIDER_UNCONFIGURED` / `GOOGLE_AUTH_UNCONFIGURED` | Provider env vars missing in production mode                                   |

---

## 6. Importing into Postman

Two ready-to-import files are included in `docs/postman/`:

1. [CareerSync.postman_collection.json](./postman/CareerSync.postman_collection.json) — All endpoints with sample payloads and test scripts that **automatically save `accessToken`, `refreshToken`, and `userId`** into your active environment on login/refresh and clear them on logout.
2. [CareerSync.local.postman_environment.json](./postman/CareerSync.local.postman_environment.json) — Preconfigured local environment variables (`baseUrl = http://localhost:5000`, `testEmail`, `testPhone`, `testOtp`, `accessToken`, `refreshToken`, `userId`, `googleIdToken`).

**Steps in Postman:**

1. Click **Import** and select both files from `backend/docs/postman/`.
2. Select the **CareerSync - Local** environment in the top-right dropdown.
3. Run **Send Email OTP** (or **Send Phone OTP**), copy the 6-digit OTP from the backend console log (or inbox), set `testOtp` (or edit the request body), and run **Verify Email OTP**.
4. Tokens are saved automatically — all **Students & Onboarding** and **Account Linking** requests work immediately.
