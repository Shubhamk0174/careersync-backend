# Build Backend Foundation – AI-Powered Student Career Guidance Platform (CareerSync)

## 1. Project Overview

We are building CareerSync, an AI-powered career guidance application designed primarily for school students.

The platform will help students explore career opportunities, discover colleges, understand suitable career paths, and receive personalized educational guidance.

For now, focus ONLY on establishing the backend foundation, database architecture, authentication system, and student onboarding.

Do not implement AI functionality yet.

---

## 2. Technology Stack

Use the following technologies:

- Runtime: Node.js
- Backend: Express.js
- Language: TypeScript
- Database: PostgreSQL
- ORM: Prisma ORM (latest stable version)
- Validation: Zod
- Authentication: JWT
- OTP: Email and SMS OTP authentication
- Google Authentication: Google OAuth 2.0
- Environment management: dotenv
- Development: tsx
- Code quality: ESLint and Prettier

Use Prisma's recommended PostgreSQL adapter configuration for the selected Prisma version.

Use strict TypeScript configuration.

---

## 3. Project Initialization

First, inspect the existing workspace.

- If empty, initialize the Express + TypeScript application from scratch.
- If a project already exists, preserve useful existing configurations and files.
- Create a clean, modular, and scalable folder structure.

Suggested structure:

backend/
├── prisma/
│ ├── schema.prisma
│ └── migrations/
│
├── src/
│ ├── config/
│ │ ├── env.ts
│ │ └── database.ts
│ │
│ ├── modules/
│ │ ├── auth/
│ │ ├── students/
│ │ └── health/
│ │
│ ├── middlewares/
│ ├── utils/
│ ├── types/
│ ├── app.ts
│ └── server.ts
│
├── .env.example
├── .gitignore
├── package.json
└── tsconfig.json

You may improve the structure if there is a clear architectural reason.

Maintain separation between routes, controllers, services, validators, and repositories where useful.

Avoid unnecessary abstraction and overengineering.

---

## 4. Database Architecture

Use PostgreSQL with Prisma.

The database must use two PostgreSQL schemas:

- `careersync_auth`: All authentication-related tables.
- `careersync`: All application-related tables.

Configure Prisma multi-schema support correctly for the selected Prisma version.

Ensure that authentication-related models are kept separate from application data models.

### A. User Model

The User model represents a student application account.

It must be stored in the `careersync_auth` schema.

Fields:

- id: UUID, primary key
- email: Optional, unique
- phone: Optional, unique
- googleId: Optional, unique
- role: Enum (STUDENT)
- isActive: Boolean
- emailVerified: Boolean
- phoneVerified: Boolean
- createdAt
- updatedAt

Important:

- Do not include ADMIN or PARENT roles.
- Admin authentication will be implemented separately in the future and must not be managed through the student User model.
- Do not implement password-based authentication.
- A user can authenticate using email OTP, phone OTP, or Google login.
- Email and phone must remain optional individually.
- At least one valid authentication method must be associated with an account.
- Support linking email, phone, and Google authentication methods to the same user account.
- Do not store plain-text OTPs.

### B. OTP Authentication

Create an authentication-related model for OTP management in `careersync_auth`.

The OTP system must support:

- Email OTP login.
- Phone OTP login.
- OTP verification.
- OTP expiration.
- OTP usage tracking.
- Secure OTP storage using hashes.
- Resending OTPs with appropriate cooldown and rate limits.

Do not implement password authentication.

### C. StudentProfile Model

The StudentProfile model stores educational and personal information.

It must be stored in the `careersync` schema.

Fields:

- id: UUID, primary key
- userId: Unique foreign key referencing User
- fullName: String (REQUIRED)
- dateOfBirth: DateTime (REQUIRED)
- classLevel: Integer (REQUIRED)
- schoolName: String (REQUIRED)

Optional fields:

- board: String
- schoolCity: String
- schoolState: String
- preferredLanguage: String
- profileImageUrl: String
- academicInterests: String array
- careerInterests: String array
- onboardingCompleted: Boolean

System fields:

- createdAt
- updatedAt

Important design decisions:

1. Full name, date of birth, class level, and school name are the only compulsory profile fields.
2. Do not make gender, address, parent occupation, family income, or other unnecessary personal information compulsory.
3. Do not store age separately. Calculate it from dateOfBirth when required.
4. Validate classLevel against supported school classes (1–12).
5. Academic interests and career interests must remain optional.
6. Preferred language must remain optional.
7. A student must be able to complete onboarding by submitting only the four required fields.
8. Keep account creation and student profile completion as separate operations.

---

## 5. Authentication System

Implement authentication using the following methods:

### Email OTP Login

- User enters their email address.
- Backend generates and sends an OTP.
- User submits the OTP for verification.
- Backend verifies the OTP.
- On successful verification, issue access and refresh tokens.

### Phone OTP Login

- User enters their phone number.
- Backend generates and sends an OTP.
- User submits the OTP for verification.
- Backend verifies the OTP.
- On successful verification, issue access and refresh tokens.

### Google Login

- Implement Google authentication using Google OAuth 2.0.
- Verify Google ID tokens on the backend.
- Validate the token's signature, issuer, audience, and expiration.
- Identify or create the corresponding user account.
- Support linking Google authentication to an existing account where ownership is verified.
- Issue the application's access and refresh tokens after successful authentication.

### JWT

Implement:

- Short-lived access tokens.
- Refresh tokens.
- Secure refresh token storage.
- Token expiration and rotation.
- Logout functionality.
- Authentication middleware.

Keep authentication logic inside the auth module.

Do not implement admin authentication.

---

## 6. Student Onboarding

Create a simple and flexible onboarding system.

### Required Information

1. Full Name
2. Date of Birth
3. Current Class
4. School Name

### Optional Information

1. Education Board
2. School City
3. School State
4. Preferred Language
5. Academic Interests
6. Career Interests

The API must accept submissions containing only the required fields.

Optional fields must never prevent onboarding completion.

Onboarding completion must be tracked through `onboardingCompleted`.

Do not introduce additional compulsory onboarding fields.

---

## 7. API Structure

Use `/api/v1` as the API prefix.

### Health

`GET /api/v1/health`

Returns:

- API status
- Database connectivity status
- Current server timestamp

### Authentication

Implement the following endpoints:

- `POST /api/v1/auth/email/send-otp`
- `POST /api/v1/auth/email/verify-otp`
- `POST /api/v1/auth/phone/send-otp`
- `POST /api/v1/auth/phone/verify-otp`
- `POST /api/v1/auth/google`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`

### Students

- `POST /api/v1/students/profile` – Creates the authenticated student's profile.
- `GET /api/v1/students/profile` – Fetches the authenticated student's profile.
- `PATCH /api/v1/students/profile` – Updates the authenticated student's profile.
- `GET /api/v1/students/onboarding-status` – Returns the student's onboarding completion status.

Use Zod for request validation.

Use appropriate HTTP status codes and consistent API response structures.

Never expose OTP hashes, refresh token hashes, or internal authentication information in API responses.

---

## 8. Backend Engineering Standards

Follow these standards throughout implementation:

- Strict TypeScript.
- Async/await.
- Centralized error handling.
- Centralized environment validation.
- Request validation using Zod.
- Proper HTTP status codes.
- Consistent API response format.
- Modular route registration.
- Secure CORS configuration.
- Helmet for HTTP security headers.
- Avoid exposing internal errors in production.
- Use Prisma transactions when multiple related database operations require atomicity.
- Avoid unnecessary database queries.
- Never commit `.env` files or secrets.
- Use UUIDs for primary identifiers.
- Enforce database-level uniqueness and referential integrity.
- Do not store redundant derived information.
- Do not add unnecessary source-code comments.

---

## 9. Environment Configuration

Create a `.env.example` containing all required environment variables.

Include the following where applicable:

```env
NODE_ENV=development
PORT=5000

DATABASE_URL=

JWT_SECRET=
JWT_ACCESS_EXPIRES_IN=
JWT_REFRESH_EXPIRES_IN=

GOOGLE_CLIENT_ID=

EMAIL_HOST=
EMAIL_PORT=
EMAIL_USER=
EMAIL_PASSWORD=
EMAIL_FROM=

SMS_PROVIDER_API_KEY=
SMS_PROVIDER_SENDER_ID=

CLIENT_URL=
```

Do not hardcode credentials or secrets.

Validate environment variables during application startup.

---

## 10. Prisma Requirements

Configure Prisma correctly for PostgreSQL multi-schema architecture.

Requirements:

- `careersync_auth` for authentication models.
- `careersync` for application models.
- Configure Prisma's PostgreSQL adapter according to the selected Prisma version.
- Generate the Prisma client.
- Create and apply the initial migration.
- Ensure UUID primary keys.
- Ensure unique fields and relations are correctly configured.
- Ensure optional fields are genuinely optional.
- Configure timestamps correctly.
- Handle database connection and disconnection properly.

Use migration-based development.

Do not use `prisma db push` as a replacement for migrations.

---

## 11. Testing and Verification

After implementation:

1. Install dependencies.
2. Verify TypeScript compilation.
3. Verify Prisma schema validation.
4. Generate the Prisma client.
5. Apply database migrations.
6. Start the Express server.
7. Test the health endpoint.
8. Test email OTP authentication.
9. Test phone OTP authentication.
10. Test Google authentication.
11. Test token refresh and logout.
12. Test student profile creation.
13. Test profile retrieval and updates.
14. Test onboarding status.
15. Test invalid input and missing required fields.

If external credentials or database connectivity are unavailable, complete the application setup and clearly report which integrations remain pending.

---

## 12. Implementation Instructions

Work incrementally in this order:

1. Inspect and initialize the project.
2. Configure Express and TypeScript.
3. Configure PostgreSQL and Prisma multi-schema architecture.
4. Implement the database schema.
5. Create and apply migrations.
6. Implement OTP and Google authentication.
7. Implement JWT access and refresh token handling.
8. Implement student profile and onboarding APIs.
9. Add validation, error handling, and security middleware.
10. Run compilation and available tests.

Do not implement AI integrations, career recommendation logic, assessments, college discovery, or other future features.

Do not introduce additional database models or compulsory fields beyond what is specified here unless technically essential to the requested authentication implementation.

---

## 13. Final Implementation Report

Before finishing, provide a concise implementation report containing:

1. Project structure.
2. Dependencies installed.
3. Database schemas and models.
4. Migration status.
5. Authentication methods implemented.
6. API endpoints implemented.
7. Required environment variables.
8. Commands to run the project.
9. Pending integrations or known issues.

The final result must be a clean, working, scalable backend foundation for CareerSync, with student authentication isolated in `careersync_auth` and application data isolated in `careersync`.
