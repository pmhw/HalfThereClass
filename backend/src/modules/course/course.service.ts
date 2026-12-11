import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/common/prisma/prisma.service';
import {
  getPaginationParams,
  buildPaginationResult,
} from '@/common/utils/pagination.util';
import { CourseListDto } from './dto/course-list.dto';
import { StaffService } from '../staff/staff.service';
import { teacherFeeView } from '../staff/fee';
import { ScheduleService } from '../schedule/schedule.service';

const courseCardSelect = {
  id: true,
  title: true,
  description: true,
  cover: true,
  price: true,
  originalPrice: true,
  rating: true,
  studentCount: true,
  lessonCount: true,
  duration: true,
  level: true,
  isFree: true,
  isHot: true,
  isRecommend: true,
  school: true,
  classroom: true,
  gradeLabel: true,
  weekday: true,
  startTime: true,
  endTime: true,
  seats: true,
  sessionFee: true,
  grabAt: true,
  teacherId: true,
  organizationId: true,
  activeSemesterId: true,
  category: { select: { id: true, name: true } },
  teacher: { select: { id: true, nickname: true } },
};

@Injectable()
export class CourseService {
  constructor(
    private prisma: PrismaService,
    private staffService: StaffService,
    private scheduleService: ScheduleService,
  ) {}

  private async activeScope() {
    const open = await this.scheduleService.currentOpenSemester();
    if (!open) return { activeSemesterId: -1 };
    // 只展示挂在当前开放学期的课；未挂学期 / 历史学期不进大厅
    return { activeSemesterId: open.id };
  }

  /**
   * 课程大厅只给出还没人认领的课。
   * 已写上 teacherId、本学期任课、预分配授权或机构承接的课，都不出现。
   */
  private async grabableWhere() {
    const open = await this.scheduleService.currentOpenSemester();
    return {
      teacherId: null,
      organizationId: null,
      grants: { none: {} },
      termTeachers: {
        none: open ? { semesterId: open.id, endedAt: null } : { endedAt: null },
      },
    };
  }

  async getCourseList(query: CourseListDto, userId?: number) {
    const { page, pageSize, skip } = getPaginationParams(query);
    const where: any = {
      status: 1,
      ...(await this.activeScope()),
      ...(await this.grabableWhere()),
    };
    const gate = await this.teacherGate(userId);

    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.keyword) {
      where.AND = [
        {
          OR: [
            { title: { contains: query.keyword } },
            { description: { contains: query.keyword } },
            { school: { contains: query.keyword } },
            { gradeLabel: { contains: query.keyword } },
          ],
        },
      ];
    }
    if (query.level) where.level = query.level;

    const orderBy: any = {};
    if (query.sortBy === 'hot') orderBy.studentCount = 'desc';
    else if (query.sortBy === 'new') orderBy.createdAt = 'desc';
    else if (query.sortBy === 'rating') orderBy.rating = 'desc';
    else orderBy.id = 'desc';

    const [list, total] = await Promise.all([
      this.prisma.course.findMany({
        where,
        skip,
        take: pageSize,
        orderBy,
        select: courseCardSelect,
      }),
      this.prisma.course.count({ where }),
    ]);

    return buildPaginationResult(
      list.map((item) => this.present(item, gate.certified, userId, gate.contracted)),
      total,
      page,
      pageSize,
    );
  }

  async getCourseDetail(id: number, userId?: number) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
        teacher: { select: { id: true, nickname: true } },
        organization: { select: { status: true, commissionMode: true, commissionValue: true, feeVisibility: true } },
        campus: { select: { name: true, address: true, province: true, city: true, lng: true, lat: true } },
        lessons: {
          where: { status: 1 },
          orderBy: { sort: 'asc' },
          select: { id: true, title: true, duration: true, sort: true, isFree: true },
        },
      },
    });
    if (!course) throw new NotFoundException('课程不存在');

    let isBought = false;
    if (userId) {
      const userCourse = await this.prisma.userCourse.findUnique({
        where: { userId_courseId: { userId, courseId: id } },
      });
      isBought = !!userCourse;
    }

    const gate = await this.teacherGate(userId);
    await this.assertHallVisible(course, userId);
    const view = this.present(course, gate.certified, userId, gate.contracted);
    if (gate.certified && !course.teacherId && userId) {
      // 与教师端其它页面同一口径：机构不允许查看则不展示；允许也只给最终课时费，不露校方价与机构抽成
      const fee = teacherFeeView(await this.staffService.quote(userId, course.id));
      if (fee.showFee && fee.teacherFee != null) {
        view.showPrice = true;
        view.coursePrice = fee.teacherFee;
        view.priceLabel = '课时费';
      }
    }
    return { ...view, isBought, lessons: course.lessons, location: this.locationOf(course) };
  }

  /** 上课地点：学校坐标为高德（GCJ-02），小程序 map / openLocation 与高德可直接使用 */
  private locationOf(course: any) {
    const campus = course.campus;
    const name = String(campus?.name || course.school || '').trim();
    const region = [campus?.province || course.province, campus?.city || course.city]
      .filter((v, i, arr) => v && arr.indexOf(v) === i)
      .join('');
    const address = String(campus?.address || '').trim() || (name ? `${region}${name}` : '');
    if (!name && !address) return null;
    const lng = campus?.lng == null ? NaN : Number(campus.lng);
    const lat = campus?.lat == null ? NaN : Number(campus.lat);
    const hasPoint = Number.isFinite(lng) && Number.isFinite(lat) && !(lng === 0 && lat === 0);
    return {
      name: name || address,
      address,
      classroom: course.classroom || '',
      lng: hasPoint ? lng : null,
      lat: hasPoint ? lat : null,
    };
  }

  /** 手机网页地图：只下发 JS Key，安全密钥由 /_AMapService 代理附加 */
  async mapConfig() {
    const rows = await this.prisma.appSetting.findMany({
      where: { key: { in: ['amapKey', 'amapSecurity'] } },
      select: { key: true, value: true },
    });
    const map = Object.fromEntries(rows.map((r) => [r.key, String(r.value || '').trim()]));
    const enabled = !!(map.amapKey && map.amapSecurity);
    return { enabled, key: enabled ? map.amapKey : '', serviceHost: '/_AMapService' };
  }

  async getRecommendCourses(limit = 6, userId?: number) {
    const gate = await this.teacherGate(userId);
    const list = await this.prisma.course.findMany({
      where: { status: 1, ...(await this.activeScope()), ...(await this.grabableWhere()) },
      take: limit,
      orderBy: [{ isRecommend: 'desc' }, { seats: 'desc' }, { id: 'desc' }],
      select: courseCardSelect,
    });
    return list.map((item) => this.present(item, gate.certified, userId, gate.contracted));
  }

  async getHotCourses(limit = 10, userId?: number) {
    const gate = await this.teacherGate(userId);
    const list = await this.prisma.course.findMany({
      where: { status: 1, ...(await this.activeScope()), ...(await this.grabableWhere()) },
      take: limit,
      orderBy: { studentCount: 'desc' },
      select: courseCardSelect,
    });
    return list.map((item) => this.present(item, gate.certified, userId, gate.contracted));
  }

  async getToday(userId?: number) {
    await this.scheduleService.completeDueSessions();
    const date = this.todayKey();
    const weekday = this.todayWeekday();
    const gate = await this.teacherGate(userId);
    const open = await this.scheduleService.currentOpenSemester();
    const sessions = await this.prisma.courseSession.findMany({
      where: {
        date,
        ...(open ? { semesterId: open.id } : {}),
        course: { status: 1 },
      },
      orderBy: { startTime: 'asc' },
      include: { course: { select: courseCardSelect } },
    });
    const liveSessions = sessions.filter((item) => ['scheduled', 'observe', 'completed'].includes(item.status));
    const source = liveSessions.length
      ? liveSessions
          .map((item) => this.present({
            ...item.course,
            startTime: item.startTime,
            endTime: item.endTime,
            sessionStatus: item.status,
            sessionNote: item.note,
            sessionDone: item.status === 'completed' || item.status === 'observe',
          }, gate.certified, userId, gate.contracted))
      : userId
        ? (await this.prisma.course.findMany({
            where: { status: 1, weekday, teacherId: userId, ...(await this.activeScope()) },
            orderBy: { startTime: 'asc' },
            select: courseCardSelect,
          })).map((item) => this.present(item, gate.certified, userId, gate.contracted))
        : [];
    const mine = source.filter((item) => item.isMine);
    const next = mine[0] || null;
    const done = !!(next && (next as any).sessionDone);
    return {
      weekday,
      certified: gate.certified,
      total: mine.length,
      courses: mine,
      next,
      checkedIn: done,
      sessionDone: done,
    };
  }

  async getSchedule(userId?: number) {
    if (!userId) return [];
    const gate = await this.teacherGate(userId);
    const courses = await this.prisma.course.findMany({
      where: {
        status: 1,
        weekday: { not: null },
        ...(await this.activeScope()),
        ...(userId ? { teacherId: userId } : {}),
      },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
      select: courseCardSelect,
    });
    return courses.map((item) => this.present(item, gate.certified, userId, gate.contracted));
  }

  async grabCourse(courseId: number, userId: number) {
    const gate = await this.teacherGate(userId);
    if (!gate.certified) throw new ForbiddenException('认证通过后才能抢课');
    if (!gate.contracted) throw new ForbiddenException('签订合同后才能抢课');
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course || course.status !== 1) throw new NotFoundException('课程不存在或已下架');
    if (course.teacherId) throw new BadRequestException('该课程已安排老师');
    if (course.organizationId) throw new BadRequestException('该课程已分配给机构，不可抢课');
    if (course.grabAt && course.grabAt.getTime() > Date.now()) throw new BadRequestException('还没到开抢时间');
    const open = await this.scheduleService.currentOpenSemester();
    if (open && course.activeSemesterId && course.activeSemesterId !== open.id) {
      throw new BadRequestException('该课程属于其他学期，暂不可抢');
    }
    await this.staffService.ensureGrant(userId, courseId);
    const updated = await this.prisma.course.update({
      where: { id: courseId },
      data: {
        teacherId: userId,
        seats: 0,
        ...(open && !course.activeSemesterId ? { activeSemesterId: open.id } : {}),
      },
      select: { id: true, title: true, teacherId: true, activeSemesterId: true },
    });
    const semesterId = updated.activeSemesterId || open?.id;
    if (semesterId) {
      await this.scheduleService.assignTermTeacher(courseId, semesterId, userId);
    }
    return updated;
  }

  async checkIn(courseId: number, userId: number) {
    // 保留接口：特殊需确认的课次可手动补记；普通课过时已自动记为已上
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('课程不存在');
    if (course.teacherId !== userId) throw new ForbiddenException('只有授课老师可以确认上课');

    const date = this.todayKey();
    const session = await this.prisma.courseSession.findFirst({
      where: {
        courseId,
        date,
        status: { in: ['scheduled', 'completed', 'observe'] },
      },
      orderBy: { startTime: 'asc' },
    });
    if (session?.completionMode === 'exempt') {
      throw new BadRequestException('本节课已标记为不计上课');
    }
    if (session && session.status === 'scheduled') {
      await this.prisma.courseSession.update({
        where: { id: session.id },
        data: { status: 'completed', completedAt: new Date(), completionMode: 'manual' },
      });
    }
    const semesterId = session?.semesterId || course.activeSemesterId || null;
    const record = await this.prisma.checkIn.upsert({
      where: { userId_courseId_date: { userId, courseId, date } },
      update: semesterId ? { semesterId } : {},
      create: { userId, courseId, date, place: course.school, semesterId },
    });
    await this.staffService.settle(userId, courseId, date, { exclusive: true, startTime: session?.startTime });
    return record;
  }

  async getCheckIn(courseId: number, userId: number) {
    await this.scheduleService.completeDueSessions();
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: courseCardSelect,
    });
    if (!course) throw new NotFoundException('课程不存在');
    const date = this.todayKey();
    const session = await this.prisma.courseSession.findFirst({
      where: { courseId, date, status: { in: ['scheduled', 'completed', 'observe'] } },
      orderBy: { startTime: 'asc' },
    });
    const record = await this.prisma.checkIn.findUnique({
      where: {
        userId_courseId_date: { userId, courseId, date },
      },
    });
    const gate = await this.teacherGate(userId);
    const done = session?.status === 'completed' || session?.status === 'observe' || !!record;
    return {
      course: this.present(course, gate.certified, userId, gate.contracted),
      checkedIn: done,
      checkInAt: session?.completedAt || record?.createdAt || null,
      place: record?.place || course.school,
      autoCompleted: session?.status === 'completed' && session?.completionMode === 'auto',
      needConfirm: session?.completionMode === 'manual' && session?.status === 'scheduled',
    };
  }

  async getMyCourses(userId: number, page: number, pageSize: number) {
    const { skip } = getPaginationParams({ page, pageSize });
    const [list, total] = await Promise.all([
      this.prisma.userCourse.findMany({
        where: { userId },
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          course: { select: { id: true, title: true, cover: true, lessonCount: true } },
        },
      }),
      this.prisma.userCourse.count({ where: { userId } }),
    ]);
    return buildPaginationResult(
      list.map((item) => ({
        ...item.course,
        progress: item.progress,
        lastLearnAt: item.lastLearnAt,
      })),
      total,
      page,
      pageSize,
    );
  }

  /** 已绑定老师、机构或预分配的课，只有对应老师本人能打开 */
  private async assertHallVisible(course: { id: number; teacherId?: number | null; organizationId?: number | null }, userId?: number) {
    if (course.teacherId) {
      if (course.teacherId !== userId) throw new NotFoundException('课程不存在');
      return;
    }
    if (course.organizationId) throw new NotFoundException('课程不存在');
    const open = await this.scheduleService.currentOpenSemester();
    const [grant, term] = await Promise.all([
      this.prisma.teacherCourseGrant.findFirst({ where: { courseId: course.id }, select: { userId: true } }),
      open
        ? this.prisma.courseTermTeacher.findFirst({
            where: { courseId: course.id, semesterId: open.id, endedAt: null },
            select: { teacherId: true },
          })
        : Promise.resolve(null),
    ]);
    if (term && term.teacherId !== userId) throw new NotFoundException('课程不存在');
    if (grant && grant.userId !== userId) throw new NotFoundException('课程不存在');
  }

  private async teacherGate(userId?: number) {
    if (!userId) return { certified: false, contracted: false };
    const cert = await this.prisma.teacherCert.findUnique({
      where: { userId },
      select: { status: true, contractStatus: true, contractSemesterId: true },
    });
    const certified = cert?.status === 'approved';
    const open = await this.scheduleService.currentOpenSemester();
    const contracted = certified
      && cert?.contractStatus === 'signed'
      && !!open
      && cert.contractSemesterId === open.id;
    return { certified, contracted };
  }

  private present(course: any, certified: boolean, userId?: number, contracted = false) {
    const grabAt = course.grabAt ? new Date(course.grabAt).getTime() : 0;
    const opened = !grabAt || grabAt <= Date.now();
    // 已分配机构的课由机构承接，开放抢课入口关掉
    const openGrab = !course.teacherId && !course.organizationId;
    const result = {
      ...course,
      grabAt,
      serverNow: Date.now(),
      showPrice: false,
      coursePrice: null,
      priceLabel: '',
      certified,
      contractSigned: contracted,
      canGrab: contracted && openGrab && opened,
      openGrab,
      isMine: !!userId && course.teacherId === userId,
      teacherName: course.teacher?.nickname || '',
    };
    // 前台 / 教师端不暴露机构归属与分成配置
    for (const key of [
      'price',
      'originalPrice',
      'sessionFee',
      'organizationId',
      'organization',
      'orgCommissionMode',
      'orgCommissionValue',
      'teacherShareMode',
      'teacherShareValue',
      'institutionShareMode',
      'institutionShareValue',
      'ownerId',
      'campus',
    ]) {
      delete result[key];
    }
    return result;
  }

  private todayWeekday() {
    const day = new Date().getDay();
    return day === 0 ? 7 : day;
  }

  private todayKey() {
    const date = new Date();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }
}
