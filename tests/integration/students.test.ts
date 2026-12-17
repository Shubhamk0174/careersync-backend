import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createAuthMiddlewares } from '../../src/middlewares/auth.middleware.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { tokenService } from '../../src/modules/auth/token.service.js';
import { HealthService } from '../../src/modules/health/health.service.js';
import { StudentsService } from '../../src/modules/students/students.service.js';
import {
  FakeEmailOtpSender,
  FakeGoogleTokenVerifier,
  FakeSmsOtpSender,
  InMemoryAuthRepository,
  InMemoryStudentsRepository,
} from '../helpers/inMemoryRepositories.js';

describe('Students & Onboarding API (/api/v1/students)', () => {
  let authRepo: InMemoryAuthRepository;
  let studentsRepo: InMemoryStudentsRepository;
  let app: ReturnType<typeof createApp>;
  let accessToken: string;
  let refreshToken: string;

  beforeEach(async () => {
    authRepo = new InMemoryAuthRepository();
    studentsRepo = new InMemoryStudentsRepository();

    const authService = new AuthService({
      repository: authRepo,
      emailProvider: new FakeEmailOtpSender(),
      smsProvider: new FakeSmsOtpSender(),
      googleProvider: new FakeGoogleTokenVerifier(),
    });

    const studentsService = new StudentsService(studentsRepo);
    const { authenticate, optionalAuthenticate } = createAuthMiddlewares((userId) =>
      authRepo.findUserAuthStatusById(userId),
    );

    app = createApp({
      healthService: new HealthService(async () => true),
      authService,
      studentsService,
      authenticateMiddleware: authenticate,
      optionalAuthenticateMiddleware: optionalAuthenticate,
    });

    const user = await authRepo.createUser({
      email: 'student@careersync.test',
      emailVerified: true,
    });
    accessToken = tokenService.issueAccessToken(user.id);
    refreshToken = tokenService.issueRefreshToken(user.id).token;
  });

  it('requires valid access token for student endpoints and rejects refresh tokens', async () => {
    const unauthRes = await request(app).get('/api/v1/students/profile');
    expect(unauthRes.status).toBe(401);

    const refreshAsBearer = await request(app)
      .get('/api/v1/students/profile')
      .set('Authorization', `Bearer ${refreshToken}`);
    expect(refreshAsBearer.status).toBe(401);
  });

  it('tracks onboarding status and completes onboarding with only the 4 required fields', async () => {
    const initialStatus = await request(app)
      .get('/api/v1/students/onboarding-status')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(initialStatus.status).toBe(200);
    expect(initialStatus.body.data).toEqual({
      onboardingCompleted: false,
      profileExists: false,
      missingRequiredFields: ['fullName', 'dateOfBirth', 'classLevel', 'schoolName'],
    });

    const notFoundProfile = await request(app)
      .get('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(notFoundProfile.status).toBe(404);

    // Submit ONLY the 4 required fields
    const createRes = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Aarav Sharma',
        dateOfBirth: '2010-05-15',
        classLevel: 10,
        schoolName: 'Delhi Public School',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.fullName).toBe('Aarav Sharma');
    expect(createRes.body.data.dateOfBirth).toBe('2010-05-15');
    expect(typeof createRes.body.data.age).toBe('number');
    expect(createRes.body.data.classLevel).toBe(10);
    expect(createRes.body.data.schoolName).toBe('Delhi Public School');
    expect(createRes.body.data.onboardingCompleted).toBe(true);
    expect(createRes.body.data.academicInterests).toEqual([]);
    expect(createRes.body.data.careerInterests).toEqual([]);

    const completedStatus = await request(app)
      .get('/api/v1/students/onboarding-status')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(completedStatus.status).toBe(200);
    expect(completedStatus.body.data).toEqual({
      onboardingCompleted: true,
      profileExists: true,
      missingRequiredFields: [],
    });

    // Duplicate POST must return 409 Conflict
    const duplicateRes = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Aarav Sharma',
        dateOfBirth: '2010-05-15',
        classLevel: 10,
        schoolName: 'Delhi Public School',
      });
    expect(duplicateRes.status).toBe(409);
  });

  it('retrieves and partially updates student profile including optional fields', async () => {
    await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Priya Verma',
        dateOfBirth: '2009-08-20',
        classLevel: 11,
        schoolName: 'National Public School',
      });

    const getRes = await request(app)
      .get('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.fullName).toBe('Priya Verma');

    const patchRes = await request(app)
      .patch('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        board: 'CBSE',
        schoolCity: 'Bengaluru',
        schoolState: 'Karnataka',
        preferredLanguage: 'English',
        profileImageUrl: 'https://cdn.example.com/avatar.png',
        academicInterests: ['Mathematics', 'Computer Science', 'mathematics'],
        careerInterests: ['Software Engineering', 'Data Science'],
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.board).toBe('CBSE');
    expect(patchRes.body.data.schoolCity).toBe('Bengaluru');
    expect(patchRes.body.data.academicInterests).toEqual(['Mathematics', 'Computer Science']);
    expect(patchRes.body.data.careerInterests).toEqual(['Software Engineering', 'Data Science']);

    // Clear optional field with null
    const clearRes = await request(app)
      .patch('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ board: null });

    expect(clearRes.status).toBe(200);
    expect(clearRes.body.data.board).toBeNull();
  });

  it('validates classLevel (1-12), dateOfBirth, missing required fields, malformed JSON, and 404 routes', async () => {
    const missingFields = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ fullName: 'Incomplete Student' });
    expect(missingFields.status).toBe(400);
    expect(missingFields.body.error.code).toBe('VALIDATION_ERROR');

    const invalidClassHigh = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Test Student',
        dateOfBirth: '2010-01-01',
        classLevel: 13,
        schoolName: 'Test School',
      });
    expect(invalidClassHigh.status).toBe(400);

    const invalidClassLow = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Test Student',
        dateOfBirth: '2010-01-01',
        classLevel: 0,
        schoolName: 'Test School',
      });
    expect(invalidClassLow.status).toBe(400);

    const futureDob = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Test Student',
        dateOfBirth: '2099-01-01',
        classLevel: 8,
        schoolName: 'Test School',
      });
    expect(futureDob.status).toBe(400);

    const malformedJson = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Content-Type', 'application/json')
      .send('{"fullName": "Broken');
    expect(malformedJson.status).toBe(400);
    expect(malformedJson.body.error.code).toBe('INVALID_JSON');

    const notFoundRoute = await request(app).get('/api/v1/unknown-endpoint');
    expect(notFoundRoute.status).toBe(404);
    expect(notFoundRoute.body.error.code).toBe('ROUTE_NOT_FOUND');

    const patchMissingProfile = await request(app)
      .patch('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ board: 'ICSE' });
    expect(patchMissingProfile.status).toBe(404);

    const emptyPatch = await request(app)
      .patch('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({});
    expect(emptyPatch.status).toBe(400);

    const invalidCalendarDob = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Test Student',
        dateOfBirth: '2010-02-30',
        classLevel: 9,
        schoolName: 'Test School',
      });
    expect(invalidCalendarDob.status).toBe(400);

    const invalidAvatarUrl = await request(app)
      .post('/api/v1/students/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Test Student',
        dateOfBirth: '2010-02-15',
        classLevel: 9,
        schoolName: 'Test School',
        profileImageUrl: 'ftp://example.com/avatar.png',
      });
    expect(invalidAvatarUrl.status).toBe(400);
  });
});
