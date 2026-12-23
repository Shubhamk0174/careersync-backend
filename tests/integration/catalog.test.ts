import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type {
  Board,
  BookmarkEntityType,
  CareerNode,
  CareerNodeStageGuidance,
  CareerRole,
  CompetitiveExam,
  District,
  ExplorationPillar,
  EducationProgram,
  MembershipPlan,
  PlanFeature,
  Region,
  RegionType,
  StudentBookmark,
  StudentExplorationProgress,
  UserSubscription,
} from '../../src/generated/prisma/client.js';
import { createAuthMiddlewares } from '../../src/middlewares/auth.middleware.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { tokenService } from '../../src/modules/auth/token.service.js';
import {
  CareersRepository,
  type CareerNodeWithCounts,
  type CareerRoleFull,
  type CareerRoleWithExams,
} from '../../src/modules/careers/careers.repository.js';
import { CareersService } from '../../src/modules/careers/careers.service.js';
import { ExploreRepository } from '../../src/modules/explore/explore.repository.js';
import { ExploreService } from '../../src/modules/explore/explore.service.js';
import type {
  CreateBookmarkInput,
  UpsertExplorationProgressInput,
} from '../../src/modules/explore/explore.types.js';
import { GeoRepository } from '../../src/modules/geo/geo.repository.js';
import { GeoService } from '../../src/modules/geo/geo.service.js';
import { HealthService } from '../../src/modules/health/health.service.js';
import {
  HigherEdRepository,
  type BoardCountRow,
  type InstitutionSearchCriteria,
  type InstitutionWithRelations,
} from '../../src/modules/higher-education/higherEd.repository.js';
import { HigherEdService } from '../../src/modules/higher-education/higherEd.service.js';
import {
  MembershipsRepository,
  type MembershipPlanWithFeatures,
  type UserSubscriptionWithPlan,
} from '../../src/modules/memberships/memberships.repository.js';
import { MembershipsService } from '../../src/modules/memberships/memberships.service.js';
import { StudentsService } from '../../src/modules/students/students.service.js';
import {
  FakeEmailOtpSender,
  FakeGoogleTokenVerifier,
  FakeSmsOtpSender,
  InMemoryAuthRepository,
  InMemoryStudentsRepository,
} from '../helpers/inMemoryRepositories.js';

const now = new Date();
const REGION_DELHI_ID = crypto.randomUUID();
const DISTRICT_NEW_DELHI_ID = crypto.randomUUID();
const BOARD_CBSE_ID = crypto.randomUUID();
const BOARD_ICSE_ID = crypto.randomUUID();
const PROG_INTER_ID = crypto.randomUUID();
const PROG_SCIENCE_ID = crypto.randomUUID();
const PROG_POLY_ID = crypto.randomUUID();
const PROG_BTECH_ID = crypto.randomUUID();
const INST_SR_ID = crypto.randomUUID();
const INST_SEC_ID = crypto.randomUUID();
const NODE_RESEARCH_ID = crypto.randomUUID();
const NODE_ENG_RES_ID = crypto.randomUUID();
const NODE_CLASS12_ONLY_ID = crypto.randomUUID();
const ROLE_AIML_ID = crypto.randomUUID();
const EXAM_GATE_ID = crypto.randomUUID();
const EXAM_NDA_ID = crypto.randomUUID();
const PLAN_FREE_ID = crypto.randomUUID();
const PLAN_SILVER_ID = crypto.randomUUID();
const PLAN_GOLD_ID = crypto.randomUUID();
const PLAN_DIAMOND_ID = crypto.randomUUID();

class FakeGeoRepo extends GeoRepository {
  regions: Region[] = [
    {
      id: REGION_DELHI_ID,
      code: 'IN-DL',
      slug: 'delhi',
      name: 'Delhi',
      regionType: 'UNION_TERRITORY',
      aliases: [],
      sortOrder: 1,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      code: 'IN-KA',
      slug: 'karnataka',
      name: 'Karnataka',
      regionType: 'STATE',
      aliases: [],
      sortOrder: 2,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
  districts: District[] = [
    {
      id: DISTRICT_NEW_DELHI_ID,
      regionId: REGION_DELHI_ID,
      slug: 'new-delhi',
      name: 'New Delhi',
      aliases: [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
  override async findRegions(type?: RegionType): Promise<Region[]> {
    return this.regions.filter((r) => !type || r.regionType === type);
  }
  override async findRegionById(regionId: string): Promise<Region | null> {
    return this.regions.find((r) => r.id === regionId) ?? null;
  }
  override async findDistrictsByRegionId(regionId: string): Promise<District[]> {
    return this.districts.filter((d) => d.regionId === regionId);
  }
}

class FakeHigherEdRepo extends HigherEdRepository {
  constructor(private readonly studentsRepo: InMemoryStudentsRepository) {
    super();
  }
  boards: Board[] = [
    {
      id: BOARD_CBSE_ID,
      code: 'CBSE',
      name: 'Central Board of Secondary Education',
      shortName: 'CBSE',
      category: 'SCHOOL_BOARD',
      sortOrder: 1,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: BOARD_ICSE_ID,
      code: 'ICSE',
      name: 'Indian Certificate of Secondary Education',
      shortName: 'ICSE',
      category: 'SCHOOL_BOARD',
      sortOrder: 2,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
  programs: EducationProgram[] = [
    {
      id: PROG_INTER_ID,
      parentId: null,
      slug: 'intermediate-plus-2',
      name: 'Intermediate (Plus 2)',
      nodeType: 'CATEGORY',
      entryStageCodes: ['CLASS_10'],
      durationLabel: '2 years',
      durationMinMonths: 24,
      durationMaxMonths: 24,
      description: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 1,
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: PROG_SCIENCE_ID,
      parentId: PROG_INTER_ID,
      slug: 'science',
      name: 'Science',
      nodeType: 'STREAM',
      entryStageCodes: ['CLASS_10'],
      durationLabel: null,
      durationMinMonths: null,
      durationMaxMonths: null,
      description: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 1,
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: PROG_POLY_ID,
      parentId: null,
      slug: 'polytechnic-engineering-diploma',
      name: 'Polytechnic Engineering Diploma',
      nodeType: 'CATEGORY',
      entryStageCodes: ['CLASS_10'],
      durationLabel: '3 years',
      durationMinMonths: 36,
      durationMaxMonths: 36,
      description: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 2,
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: PROG_BTECH_ID,
      parentId: null,
      slug: 'btech',
      name: 'B.Tech',
      nodeType: 'COURSE',
      entryStageCodes: ['CLASS_12'],
      durationLabel: '4 years',
      durationMinMonths: 48,
      durationMaxMonths: 48,
      description: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 3,
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
  institutions: InstitutionWithRelations[] = [
    {
      id: INST_SR_ID,
      institutionType: 'SCHOOL',
      boardId: BOARD_CBSE_ID,
      externalId: '2700001',
      schoolCode: '29022',
      name: 'PM SHRI KENDRIYA VIDYALAYA',
      educationLevel: 'SENIOR_SECONDARY',
      genderType: 'UNKNOWN',
      regionId: REGION_DELHI_ID,
      districtId: DISTRICT_NEW_DELHI_ID,
      rawStateName: 'DELHI',
      rawDistrictName: 'NEW DELHI',
      address: 'ANDREWS GANJ NEW DELHI',
      principalName: 'VIVEK YADAV',
      websiteUrl: 'https://www.andrewsganj.kvs.ac.in',
      sourceUrl: 'https://saras.cbse.gov.in/SARAS/AffiliatedList/AfflicationDetails/2700001',
      streamDataStatus: 'UNKNOWN',
      importBatchId: null,
      isActive: true,
      metadata: { sheetName: 'Delhi' },
      createdAt: now,
      updatedAt: now,
      board: { code: 'CBSE', name: 'Central Board of Secondary Education', shortName: 'CBSE' },
      region: { id: REGION_DELHI_ID, name: 'Delhi' },
      district: { id: DISTRICT_NEW_DELHI_ID, name: 'New Delhi' },
      programs: [],
    },
    {
      id: INST_SEC_ID,
      institutionType: 'SCHOOL',
      boardId: BOARD_CBSE_ID,
      externalId: '2700002',
      schoolCode: '29099',
      name: 'SECONDARY ONLY SCHOOL',
      educationLevel: 'SECONDARY',
      genderType: 'GIRLS',
      regionId: REGION_DELHI_ID,
      districtId: DISTRICT_NEW_DELHI_ID,
      rawStateName: 'DELHI',
      rawDistrictName: 'NEW DELHI',
      address: 'NEW DELHI',
      principalName: null,
      websiteUrl: null,
      sourceUrl: null,
      streamDataStatus: 'CONFIRMED',
      importBatchId: null,
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
      board: { code: 'CBSE', name: 'Central Board of Secondary Education', shortName: 'CBSE' },
      region: { id: REGION_DELHI_ID, name: 'Delhi' },
      district: { id: DISTRICT_NEW_DELHI_ID, name: 'New Delhi' },
      programs: [{ isVerified: true, program: { id: PROG_SCIENCE_ID, slug: 'science', name: 'Science' } }],
    },
  ];
  override async findBoardsWithCounts(): Promise<BoardCountRow[]> {
    return this.boards.map((board) => {
      const matching = this.institutions.filter((i) => i.boardId === board.id);
      return {
        board,
        totalCount: matching.length,
        seniorSecondaryCount: matching.filter((i) => i.educationLevel === 'SENIOR_SECONDARY').length,
      };
    });
  }
  override async findProgramsByParent(parentId: string | null) {
    return this.programs
      .filter((p) => p.parentId === parentId && p.contentStatus === 'PUBLISHED')
      .map((p) => ({
        ...p,
        childCount: this.programs.filter((c) => c.parentId === p.id).length,
        mappedInstitutionCount: 0,
      }));
  }
  override async findProgramById(id: string) {
    return this.programs.find((p) => p.id === id) ?? null;
  }
  override async countSeniorSecondarySchools() {
    return this.institutions.filter((i) => i.educationLevel === 'SENIOR_SECONDARY').length;
  }
  override async findStudentClassLevel(userId: string) {
    const p = await this.studentsRepo.findByUserId(userId);
    return p?.classLevel ?? null;
  }
  override async searchInstitutions(criteria: InstitutionSearchCriteria) {
    const filtered = this.institutions.filter((i) => {
      if (criteria.level !== 'ALL' && i.educationLevel !== criteria.level) return false;
      if (criteria.boardCode && i.board.code !== criteria.boardCode.toUpperCase()) return false;
      if (criteria.regionId && i.regionId !== criteria.regionId) return false;
      if (criteria.districtId && i.districtId !== criteria.districtId) return false;
      if (criteria.gender) {
        if (criteria.includeUnknownGender) {
          if (i.genderType !== criteria.gender && i.genderType !== 'UNKNOWN') return false;
        } else if (i.genderType !== criteria.gender) {
          return false;
        }
      }
      if (criteria.programId) {
        const hasProg = (i.programs ?? []).some((pl) => pl.program.id === criteria.programId);
        if (criteria.includeUnknownStream) {
          if (!hasProg && i.streamDataStatus !== 'UNKNOWN') return false;
        } else if (!hasProg) {
          return false;
        }
      }
      if (criteria.q && !i.name.toLowerCase().includes(criteria.q.toLowerCase())) return false;
      return true;
    });
    return {
      items: filtered.slice(criteria.skip, criteria.skip + criteria.take),
      total: filtered.length,
    };
  }
  override async findInstitutionById(id: string) {
    return this.institutions.find((i) => i.id === id) ?? null;
  }
}

class FakeCareersRepo extends CareersRepository {
  constructor(private readonly studentsRepo: InMemoryStudentsRepository) {
    super();
  }
  nodes: CareerNode[] = [
    {
      id: NODE_RESEARCH_ID,
      parentId: null,
      slug: 'research',
      name: 'Research',
      depth: 0,
      nodeType: 'SECTOR',
      visibleStageCodes: [],
      description: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 1,
      isActive: true,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: NODE_ENG_RES_ID,
      parentId: NODE_RESEARCH_ID,
      slug: 'research-engineering-field',
      name: 'Engineering Field',
      depth: 1,
      nodeType: 'TRACK',
      visibleStageCodes: [],
      description: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 1,
      isActive: true,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: NODE_CLASS12_ONLY_ID,
      parentId: null,
      slug: 'post-12-direct-track',
      name: 'Post-12 Direct Track',
      depth: 0,
      nodeType: 'SECTOR',
      visibleStageCodes: ['CLASS_12'],
      description: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 2,
      isActive: true,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
  ];
  guidances: CareerNodeStageGuidance[] = [
    {
      careerNodeId: NODE_ENG_RES_ID,
      stageCode: 'CLASS_10',
      summaryOverride: null,
      nextStepHint: 'Choose Science (PCM) after Class 10.',
      recommendedProgramIds: [PROG_SCIENCE_ID],
      sortOrder: null,
      isHighlighted: true,
      updatedAt: now,
    },
  ];
  exams: CompetitiveExam[] = [
    {
      id: EXAM_GATE_ID,
      slug: 'gate',
      name: 'GATE',
      shortName: 'GATE',
      conductingBody: 'IITs/IISc',
      minEntryStageCode: 'UNDERGRADUATE',
      postsSummary: 'PSU & M.Tech',
      indicativeBasicPayInr: null,
      payDisplayText: 'Organisation-specific',
      eligibleBranches: ['CSE'],
      eligibilitySummary: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 1,
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: EXAM_NDA_ID,
      slug: 'nda',
      name: 'NDA/NA',
      shortName: 'NDA',
      conductingBody: 'UPSC',
      minEntryStageCode: 'CLASS_12',
      postsSummary: 'Armed Forces Officers',
      indicativeBasicPayInr: 56100,
      payDisplayText: '₹56,100',
      eligibleBranches: [],
      eligibilitySummary: null,
      contentStatus: 'PUBLISHED',
      sortOrder: 2,
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
  roles: CareerRole[] = [
    {
      id: ROLE_AIML_ID,
      slug: 'ai-ml-research-scientist',
      title: 'AI/ML Research Scientist',
      shortCode: null,
      sectorType: 'RESEARCH',
      serviceGroup: null,
      minQualificationStageCode: 'UNDERGRADUATE',
      summary: null,
      typicalQualification: 'B.Tech/M.Tech',
      researchDomain: 'Disease prediction and diagnosis',
      engineeringBranches: ['CSE', 'ECE'],
      recruitingOrg: null,
      contentStatus: 'PUBLISHED',
      isActive: true,
      metadata: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
  override async findStudentClassLevel(userId: string) {
    const p = await this.studentsRepo.findByUserId(userId);
    return p?.classLevel ?? null;
  }
  override async findAllPublishedNodesWithCounts(
    stageCode: string | null,
  ): Promise<CareerNodeWithCounts[]> {
    return this.nodes.map((n) => ({
      ...n,
      childCount: this.nodes.filter((c) => c.parentId === n.id).length,
      roleCount: n.id === NODE_ENG_RES_ID ? 1 : 0,
      guidance:
        stageCode
          ? (this.guidances.find((g) => g.careerNodeId === n.id && g.stageCode === stageCode) ?? null)
          : null,
    }));
  }
  override async findNodeBySlug(
    slug: string,
    stageCode: string | null,
  ): Promise<CareerNodeWithCounts | null> {
    const all = await this.findAllPublishedNodesWithCounts(stageCode);
    return all.find((n) => n.slug === slug) ?? null;
  }
  override async findRolesForNode(careerNodeId: string): Promise<CareerRoleWithExams[]> {
    if (careerNodeId !== NODE_ENG_RES_ID) return [];
    return [
      {
        ...this.roles[0]!,
        groupLabel: 'Engineering-Related Medical Research',
        sortOrder: 1,
        exams: [this.exams[0]!],
      },
    ];
  }
  override async findRoleBySlug(slug: string): Promise<CareerRoleFull | null> {
    const role = this.roles.find((r) => r.slug === slug);
    if (!role) return null;
    return {
      ...role,
      exams: [this.exams[0]!],
      relatedNodes: [
        {
          id: NODE_ENG_RES_ID,
          slug: 'research-engineering-field',
          name: 'Engineering Field',
          groupLabel: 'Engineering-Related Medical Research',
        },
      ],
    };
  }
  override async findExams(filter: { q?: string; minEntryStage?: string }) {
    return this.exams.filter((e) => {
      if (filter.minEntryStage && e.minEntryStageCode !== filter.minEntryStage.toUpperCase()) {
        return false;
      }
      if (filter.q && !e.name.toLowerCase().includes(filter.q.toLowerCase())) {
        return false;
      }
      return true;
    });
  }
}

class FakeMembershipsRepo extends MembershipsRepository {
  constructor(private readonly studentsRepo: InMemoryStudentsRepository) {
    super();
  }
  plans: MembershipPlanWithFeatures[] = [
    {
      id: PLAN_FREE_ID,
      tier: 'FREE',
      name: 'Free',
      tagline: 'Start exploring',
      priceInrPaise: 0,
      currency: 'INR',
      billingInterval: 'NONE',
      applicableStageCodes: [],
      unlocksPersonalRoadmap: false,
      isRecommended: false,
      sortOrder: 1,
      isActive: true,
      metadata: { pricingFinalized: true },
      createdAt: now,
      updatedAt: now,
      features: [] as PlanFeature[],
    },
    {
      id: PLAN_SILVER_ID,
      tier: 'SILVER',
      name: 'Silver Membership',
      tagline: 'Core roadmap',
      priceInrPaise: 49900,
      currency: 'INR',
      billingInterval: 'YEARLY',
      applicableStageCodes: [],
      unlocksPersonalRoadmap: true,
      isRecommended: false,
      sortOrder: 2,
      isActive: true,
      metadata: { pricingFinalized: false },
      createdAt: now,
      updatedAt: now,
      features: [],
    },
    {
      id: PLAN_GOLD_ID,
      tier: 'GOLD',
      name: 'Gold Membership',
      tagline: 'Multiple roadmaps',
      priceInrPaise: 99900,
      currency: 'INR',
      billingInterval: 'YEARLY',
      applicableStageCodes: [],
      unlocksPersonalRoadmap: true,
      isRecommended: true,
      sortOrder: 3,
      isActive: true,
      metadata: { pricingFinalized: false },
      createdAt: now,
      updatedAt: now,
      features: [],
    },
    {
      id: PLAN_DIAMOND_ID,
      tier: 'DIAMOND',
      name: 'Diamond Membership',
      tagline: 'Priority mentorship',
      priceInrPaise: 199900,
      currency: 'INR',
      billingInterval: 'YEARLY',
      applicableStageCodes: [],
      unlocksPersonalRoadmap: true,
      isRecommended: false,
      sortOrder: 4,
      isActive: true,
      metadata: { pricingFinalized: false },
      createdAt: now,
      updatedAt: now,
      features: [],
    },
  ];
  subscriptions: Array<UserSubscription & { plan: MembershipPlan }> = [];
  override async findActivePlans() {
    return this.plans;
  }
  override async findActiveSubscriptionByUserId(
    userId: string,
  ): Promise<UserSubscriptionWithPlan | null> {
    return (
      this.subscriptions.find((s) => s.userId === userId && s.status === 'ACTIVE') ?? null
    );
  }
  override async findStudentClassLevel(userId: string) {
    const p = await this.studentsRepo.findByUserId(userId);
    return p?.classLevel ?? null;
  }
}

class FakeExploreRepo extends ExploreRepository {
  constructor(private readonly studentsRepo: InMemoryStudentsRepository) {
    super();
  }
  pillars: ExplorationPillar[] = [
    {
      id: crypto.randomUUID(),
      code: 'HIGHER_EDUCATION',
      title: 'Higher Education',
      subtitle: 'Stepwise courses & schools',
      visibleStageCodes: [],
      isPaid: false,
      minPlanTier: null,
      sortOrder: 1,
      isActive: true,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      code: 'CAREER_OPTIONS',
      title: 'Career Options',
      subtitle: 'Stepwise career paths',
      visibleStageCodes: [],
      isPaid: false,
      minPlanTier: null,
      sortOrder: 2,
      isActive: true,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      code: 'PERSONAL_ROADMAP',
      title: 'Personal Road Map',
      subtitle: 'Paid personalized plan',
      visibleStageCodes: [],
      isPaid: true,
      minPlanTier: 'SILVER',
      sortOrder: 3,
      isActive: true,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
  ];
  bookmarks: StudentBookmark[] = [];
  progress: StudentExplorationProgress[] = [];
  override async findActivePillars() {
    return this.pillars;
  }
  override async findStudentClassLevel(userId: string) {
    const p = await this.studentsRepo.findByUserId(userId);
    return p?.classLevel ?? null;
  }
  override async findBookmarks(userId: string, entityType?: BookmarkEntityType) {
    return this.bookmarks.filter(
      (b) => b.userId === userId && (!entityType || b.entityType === entityType),
    );
  }
  override async upsertBookmark(userId: string, input: CreateBookmarkInput) {
    const existing = this.bookmarks.find(
      (b) =>
        b.userId === userId &&
        b.entityType === input.entityType &&
        b.entityId === input.entityId,
    );
    if (existing) {
      existing.note = input.note ?? null;
      return existing;
    }
    const created: StudentBookmark = {
      id: crypto.randomUUID(),
      userId,
      entityType: input.entityType,
      entityId: input.entityId,
      note: input.note ?? null,
      createdAt: new Date(),
    };
    this.bookmarks.push(created);
    return created;
  }
  override async deleteBookmarkById(userId: string, bookmarkId: string) {
    const idx = this.bookmarks.findIndex((b) => b.id === bookmarkId && b.userId === userId);
    if (idx === -1) return false;
    this.bookmarks.splice(idx, 1);
    return true;
  }
  override async findExplorationProgress(
    userId: string,
    filter: { stageCode?: string; pillarCode?: string },
  ) {
    return this.progress.filter(
      (p) =>
        p.userId === userId &&
        (!filter.stageCode || p.stageCode === filter.stageCode) &&
        (!filter.pillarCode || p.pillarCode === filter.pillarCode),
    );
  }
  override async upsertExplorationProgress(
    userId: string,
    stageCode: string,
    input: UpsertExplorationProgressInput,
  ) {
    const existing = this.progress.find(
      (p) =>
        p.userId === userId &&
        p.stageCode === stageCode &&
        p.pillarCode === input.pillarCode,
    );
    if (existing) {
      existing.selectedPath = input.selectedPath as typeof existing.selectedPath;
      existing.lastStep = input.lastStep ?? null;
      existing.updatedAt = new Date();
      return existing;
    }
    const created: StudentExplorationProgress = {
      id: crypto.randomUUID(),
      userId,
      stageCode,
      pillarCode: input.pillarCode,
      selectedPath: input.selectedPath as StudentExplorationProgress['selectedPath'],
      lastStep: input.lastStep ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.progress.push(created);
    return created;
  }
}

describe('Post-onboarding Catalog, Career Tree, Journey & Memberships APIs', () => {
  let authRepo: InMemoryAuthRepository;
  let studentsRepo: InMemoryStudentsRepository;
  let membershipsRepo: FakeMembershipsRepo;
  let app: ReturnType<typeof createApp>;
  let student1Id: string;
  let token1: string;
  let token2: string;

  beforeEach(async () => {
    authRepo = new InMemoryAuthRepository();
    studentsRepo = new InMemoryStudentsRepository();
    membershipsRepo = new FakeMembershipsRepo(studentsRepo);
    const membershipsService = new MembershipsService(membershipsRepo);
    const { authenticate, optionalAuthenticate } = createAuthMiddlewares((userId) =>
      authRepo.findUserAuthStatusById(userId),
    );

    app = createApp({
      healthService: new HealthService(async () => true),
      authService: new AuthService({
        repository: authRepo,
        emailProvider: new FakeEmailOtpSender(),
        smsProvider: new FakeSmsOtpSender(),
        googleProvider: new FakeGoogleTokenVerifier(),
      }),
      studentsService: new StudentsService(studentsRepo),
      geoService: new GeoService(new FakeGeoRepo()),
      higherEdService: new HigherEdService(new FakeHigherEdRepo(studentsRepo)),
      careersService: new CareersService(new FakeCareersRepo(studentsRepo)),
      membershipsService,
      exploreService: new ExploreService(new FakeExploreRepo(studentsRepo), membershipsService),
      authenticateMiddleware: authenticate,
      optionalAuthenticateMiddleware: optionalAuthenticate,
    });

    const user1 = await authRepo.createUser({ email: 'c10@test.dev', emailVerified: true });
    student1Id = user1.id;
    token1 = tokenService.issueAccessToken(user1.id);
    await studentsRepo.create(user1.id, {
      fullName: 'Aarav',
      dateOfBirth: new Date('2010-05-01'),
      classLevel: 10,
      schoolName: 'KV',
    });

    const user2 = await authRepo.createUser({ email: 'other@test.dev', emailVerified: true });
    token2 = tokenService.issueAccessToken(user2.id);
    await studentsRepo.create(user2.id, {
      fullName: 'Diya',
      dateOfBirth: new Date('2008-05-01'),
      classLevel: 12,
      schoolName: 'DPS',
    });
  });

  it('serves regions & districts with filtering and validation', async () => {
    const uts = await request(app).get('/api/v1/geo/regions?type=UNION_TERRITORY');
    expect(uts.status).toBe(200);
    expect(uts.body.data).toHaveLength(1);
    expect(uts.body.data[0].code).toBe('IN-DL');

    const dists = await request(app).get(`/api/v1/geo/regions/${REGION_DELHI_ID}/districts`);
    expect(dists.status).toBe(200);
    expect(dists.body.data[0].name).toBe('New Delhi');

    const badUuid = await request(app).get('/api/v1/geo/regions/not-a-uuid/districts');
    expect(badUuid.status).toBe(400);
  });

  it('returns the 3 post-onboarding options with lock state based on membership tier', async () => {
    const freeHome = await request(app)
      .get('/api/v1/explore/home')
      .set('Authorization', `Bearer ${token1}`);
    expect(freeHome.status).toBe(200);
    expect(freeHome.body.data.stageCode).toBe('CLASS_10');
    expect(freeHome.body.data.activeTier).toBe('FREE');
    expect(freeHome.body.data.pillars).toHaveLength(3);
    expect(freeHome.body.data.pillars.find((p: { code: string }) => p.code === 'PERSONAL_ROADMAP').isLocked).toBe(true);

    // Grant Silver subscription
    membershipsRepo.subscriptions.push({
      id: crypto.randomUUID(),
      userId: student1Id,
      planId: PLAN_SILVER_ID,
      status: 'ACTIVE',
      startsAt: now,
      expiresAt: null,
      provider: 'MANUAL',
      externalSubscriptionId: null,
      createdAt: now,
      updatedAt: now,
      plan: membershipsRepo.plans[1]!,
    });

    const paidHome = await request(app)
      .get('/api/v1/explore/home')
      .set('Authorization', `Bearer ${token1}`);
    expect(paidHome.body.data.activeTier).toBe('SILVER');
    expect(paidHome.body.data.pillars.find((p: { code: string }) => p.code === 'PERSONAL_ROADMAP').isLocked).toBe(false);
  });

  it('supports stepwise Higher Education programs and Express 5 validated institution search', async () => {
    const filters = await request(app)
      .get('/api/v1/higher-education/filters')
      .set('Authorization', `Bearer ${token1}`);
    expect(filters.status).toBe(200);
    expect(filters.body.data.streams).toHaveLength(3);
    expect(filters.body.data.boards.find((b: { code: string }) => b.code === 'CBSE').seniorSecondaryCount).toBe(1);

    // Class 10 student sees CLASS_10 programs only (not B.Tech which is CLASS_12)
    const rootProgs = await request(app)
      .get('/api/v1/higher-education/programs')
      .set('Authorization', `Bearer ${token1}`);
    expect(rootProgs.status).toBe(200);
    expect(rootProgs.body.data.map((p: { slug: string }) => p.slug)).toEqual([
      'intermediate-plus-2',
      'polytechnic-engineering-diploma',
    ]);

    const children = await request(app)
      .get(`/api/v1/higher-education/programs/${PROG_INTER_ID}/children`)
      .set('Authorization', `Bearer ${token1}`);
    expect(children.status).toBe(200);
    expect(children.body.data.children[0].slug).toBe('science');
    expect(children.body.data.children[0].streamDataVerified).toBe(false);

    // Default level = SENIOR_SECONDARY, includeUnknownStream=true returns KV
    const defaultSearch = await request(app)
      .get(`/api/v1/higher-education/institutions?programId=${PROG_SCIENCE_ID}&page=1&limit=10`)
      .set('Authorization', `Bearer ${token1}`);
    expect(defaultSearch.status).toBe(200);
    expect(defaultSearch.body.data.items).toHaveLength(1);
    expect(defaultSearch.body.data.items[0].educationLevel).toBe('SENIOR_SECONDARY');
    expect(defaultSearch.body.data.items[0].streamDataStatus).toBe('UNKNOWN');
    expect(defaultSearch.body.data.pagination.total).toBe(1);

    // Strict filter includeUnknownStream=false hides unverified KV
    const strictSearch = await request(app)
      .get(
        `/api/v1/higher-education/institutions?programId=${PROG_SCIENCE_ID}&includeUnknownStream=false`,
      )
      .set('Authorization', `Bearer ${token1}`);
    expect(strictSearch.status).toBe(200);
    expect(strictSearch.body.data.items).toHaveLength(0);

    // level=ALL + strict verified stream returns secondary school
    const allLevelSearch = await request(app)
      .get(
        `/api/v1/higher-education/institutions?level=ALL&programId=${PROG_SCIENCE_ID}&includeUnknownStream=false&gender=GIRLS&includeUnknownGender=false`,
      )
      .set('Authorization', `Bearer ${token1}`);
    expect(allLevelSearch.status).toBe(200);
    expect(allLevelSearch.body.data.items).toHaveLength(1);
    expect(allLevelSearch.body.data.items[0].id).toBe(INST_SEC_ID);

    // Detail includes SARAS sourceUrl
    const detail = await request(app)
      .get(`/api/v1/higher-education/institutions/${INST_SR_ID}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.sourceUrl).toContain('saras.cbse.gov.in');
  });

  it('reuses shared Career Options across Class 10 and Class 12 with stageGuidance and exam filters', async () => {
    // Class 10 sees shared "research" node, NOT CLASS_12-restricted node
    const c10Roots = await request(app)
      .get('/api/v1/careers/nodes')
      .set('Authorization', `Bearer ${token1}`);
    expect(c10Roots.status).toBe(200);
    expect(c10Roots.body.data.map((n: { slug: string }) => n.slug)).toEqual(['research']);

    // Class 12 sees BOTH shared "research" AND CLASS_12-only node
    const c12Roots = await request(app)
      .get('/api/v1/careers/nodes')
      .set('Authorization', `Bearer ${token2}`);
    expect(c12Roots.status).toBe(200);
    expect(c12Roots.body.data.map((n: { slug: string }) => n.slug)).toEqual([
      'research',
      'post-12-direct-track',
    ]);

    // Class 10 receives stageGuidance on shared engineering-field node
    const nodeRes = await request(app)
      .get('/api/v1/careers/nodes/research-engineering-field')
      .set('Authorization', `Bearer ${token1}`);
    expect(nodeRes.status).toBe(200);
    expect(nodeRes.body.data.breadcrumbs).toHaveLength(2);
    expect(nodeRes.body.data.stageGuidance.nextStepHint).toContain('Science');

    const detailsRes = await request(app)
      .get('/api/v1/careers/nodes/research-engineering-field/details')
      .set('Authorization', `Bearer ${token1}`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.body.data.totalRoles).toBe(1);
    expect(detailsRes.body.data.exams[0].shortName).toBe('GATE');

    const ndaRes = await request(app)
      .get('/api/v1/careers/exams?minEntryStage=CLASS_12')
      .set('Authorization', `Bearer ${token1}`);
    expect(ndaRes.status).toBe(200);
    expect(ndaRes.body.data).toHaveLength(1);
    expect(ndaRes.body.data[0].shortName).toBe('NDA');
  });

  it('gates Personal Road Map behind paid memberships while serving the 4 pricing tiers', async () => {
    const publicPlans = await request(app).get('/api/v1/memberships/plans');
    expect(publicPlans.status).toBe(200);
    expect(publicPlans.body.data.map((p: { tier: string }) => p.tier)).toEqual([
      'FREE',
      'SILVER',
      'GOLD',
      'DIAMOND',
    ]);
    expect(publicPlans.body.data.every((p: { isCurrentPlan: boolean }) => !p.isCurrentPlan)).toBe(true);

    const gated = await request(app)
      .get('/api/v1/roadmaps/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(gated.status).toBe(403);
    expect(gated.body.error.code).toBe('PLAN_UPGRADE_REQUIRED');
    expect(gated.body.data.currentTier).toBe('FREE');
    expect(gated.body.data.plans).toHaveLength(4);

    // Upgrade student to GOLD
    membershipsRepo.subscriptions.push({
      id: crypto.randomUUID(),
      userId: student1Id,
      planId: PLAN_GOLD_ID,
      status: 'ACTIVE',
      startsAt: now,
      expiresAt: null,
      provider: 'MANUAL',
      externalSubscriptionId: null,
      createdAt: now,
      updatedAt: now,
      plan: membershipsRepo.plans[2]!,
    });

    const unlocked = await request(app)
      .get('/api/v1/roadmaps/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(unlocked.status).toBe(200);
    expect(unlocked.body.data.unlocked).toBe(true);
    expect(unlocked.body.data.tier).toBe('GOLD');
  });

  it('isolates bookmarks per user and scopes exploration state per stage', async () => {
    const saveBm = await request(app)
      .post('/api/v1/students/bookmarks')
      .set('Authorization', `Bearer ${token1}`)
      .send({ entityType: 'INSTITUTION', entityId: INST_SR_ID, note: 'Top choice' });
    expect(saveBm.status).toBe(201);
    const bmId = saveBm.body.data.id as string;

    // Another user cannot delete student1's bookmark
    const foreignDelete = await request(app)
      .delete(`/api/v1/students/bookmarks/${bmId}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(foreignDelete.status).toBe(404);

    const ownDelete = await request(app)
      .delete(`/api/v1/students/bookmarks/${bmId}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(ownDelete.status).toBe(200);

    // Save exploration state for CLASS_10 and CLASS_12 separately
    await request(app)
      .put('/api/v1/students/exploration-state')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        pillarCode: 'HIGHER_EDUCATION',
        selectedPath: { programId: PROG_INTER_ID, stream: 'science' },
        lastStep: 'FILTER_LOCATION',
      });
    await request(app)
      .put('/api/v1/students/exploration-state')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        stageCode: 'CLASS_12',
        pillarCode: 'HIGHER_EDUCATION',
        selectedPath: { programId: PROG_BTECH_ID },
        lastStep: 'SELECT_COURSE',
      });

    const c10State = await request(app)
      .get('/api/v1/students/exploration-state')
      .set('Authorization', `Bearer ${token1}`);
    expect(c10State.status).toBe(200);
    expect(c10State.body.data).toHaveLength(1);
    expect(c10State.body.data[0].stageCode).toBe('CLASS_10');

    const c12State = await request(app)
      .get('/api/v1/students/exploration-state?stage=CLASS_12')
      .set('Authorization', `Bearer ${token1}`);
    expect(c12State.status).toBe(200);
    expect(c12State.body.data[0].selectedPath.programId).toBe(PROG_BTECH_ID);
  });
});
