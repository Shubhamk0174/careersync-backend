import type { StudentProfile } from '../../generated/prisma/client.js';
import { calculateAge, formatDateOnly } from '../../utils/date.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { type StudentsRepository, studentsRepository } from './students.repository.js';
import type {
  CreateStudentProfileInput,
  OnboardingStatusDto,
  StudentProfileDto,
  UpdateStudentProfileInput,
} from './students.types.js';

const REQUIRED_ONBOARDING_FIELDS = ['fullName', 'dateOfBirth', 'classLevel', 'schoolName'];

function toStudentProfileDto(profile: StudentProfile): StudentProfileDto {
  return {
    id: profile.id,
    userId: profile.userId,
    fullName: profile.fullName,
    dateOfBirth: formatDateOnly(profile.dateOfBirth),
    age: calculateAge(profile.dateOfBirth),
    classLevel: profile.classLevel,
    schoolName: profile.schoolName,
    board: profile.board,
    schoolCity: profile.schoolCity,
    schoolState: profile.schoolState,
    preferredLanguage: profile.preferredLanguage,
    profileImageUrl: profile.profileImageUrl,
    academicInterests: profile.academicInterests,
    careerInterests: profile.careerInterests,
    onboardingCompleted: profile.onboardingCompleted,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export class StudentsService {
  constructor(private readonly repository: StudentsRepository = studentsRepository) {}

  async createProfile(
    userId: string,
    input: CreateStudentProfileInput,
  ): Promise<StudentProfileDto> {
    const existing = await this.repository.findByUserId(userId);
    if (existing) {
      throw new ConflictError(
        'Student profile already exists. Use PATCH to update your profile.',
        'PROFILE_ALREADY_EXISTS',
      );
    }

    const created = await this.repository.create(userId, input);
    return toStudentProfileDto(created);
  }

  async getProfile(userId: string): Promise<StudentProfileDto> {
    const profile = await this.repository.findByUserId(userId);
    if (!profile) {
      throw new NotFoundError('Student profile not found', 'PROFILE_NOT_FOUND');
    }

    return toStudentProfileDto(profile);
  }

  async updateProfile(
    userId: string,
    input: UpdateStudentProfileInput,
  ): Promise<StudentProfileDto> {
    const existing = await this.repository.findByUserId(userId);
    if (!existing) {
      throw new NotFoundError('Student profile not found', 'PROFILE_NOT_FOUND');
    }

    const updated = await this.repository.updateByUserId(userId, input);
    return toStudentProfileDto(updated);
  }

  async getOnboardingStatus(userId: string): Promise<OnboardingStatusDto> {
    const profile = await this.repository.findByUserId(userId);

    if (!profile) {
      return {
        onboardingCompleted: false,
        profileExists: false,
        missingRequiredFields: [...REQUIRED_ONBOARDING_FIELDS],
      };
    }

    return {
      onboardingCompleted: profile.onboardingCompleted,
      profileExists: true,
      missingRequiredFields: [],
    };
  }
}

export const studentsService = new StudentsService();
