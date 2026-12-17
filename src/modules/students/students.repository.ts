import { getDb, type DbClient } from '../../config/database.js';
import type { StudentProfile } from '../../generated/prisma/client.js';
import type { CreateStudentProfileInput, UpdateStudentProfileInput } from './students.types.js';

export class StudentsRepository {
  async findByUserId(userId: string, db: DbClient = getDb()): Promise<StudentProfile | null> {
    return db.studentProfile.findUnique({
      where: { userId },
    });
  }

  async create(
    userId: string,
    input: CreateStudentProfileInput,
    db: DbClient = getDb(),
  ): Promise<StudentProfile> {
    return db.studentProfile.create({
      data: {
        userId,
        fullName: input.fullName,
        dateOfBirth: input.dateOfBirth,
        classLevel: input.classLevel,
        schoolName: input.schoolName,
        board: input.board ?? null,
        schoolCity: input.schoolCity ?? null,
        schoolState: input.schoolState ?? null,
        preferredLanguage: input.preferredLanguage ?? null,
        profileImageUrl: input.profileImageUrl ?? null,
        academicInterests: input.academicInterests ?? [],
        careerInterests: input.careerInterests ?? [],
        onboardingCompleted: true,
      },
    });
  }

  async updateByUserId(
    userId: string,
    input: UpdateStudentProfileInput,
    db: DbClient = getDb(),
  ): Promise<StudentProfile> {
    return db.studentProfile.update({
      where: { userId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
        ...(input.classLevel !== undefined ? { classLevel: input.classLevel } : {}),
        ...(input.schoolName !== undefined ? { schoolName: input.schoolName } : {}),
        ...(input.board !== undefined ? { board: input.board } : {}),
        ...(input.schoolCity !== undefined ? { schoolCity: input.schoolCity } : {}),
        ...(input.schoolState !== undefined ? { schoolState: input.schoolState } : {}),
        ...(input.preferredLanguage !== undefined
          ? { preferredLanguage: input.preferredLanguage }
          : {}),
        ...(input.profileImageUrl !== undefined ? { profileImageUrl: input.profileImageUrl } : {}),
        ...(input.academicInterests !== undefined
          ? { academicInterests: input.academicInterests }
          : {}),
        ...(input.careerInterests !== undefined ? { careerInterests: input.careerInterests } : {}),
      },
    });
  }
}

export const studentsRepository = new StudentsRepository();
