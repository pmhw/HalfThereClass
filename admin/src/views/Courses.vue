<template>
  <section>
    <div class="page-head">
      <div>
        <h1>课程管理</h1>
        <p>用于管理课程、教师、价格和课程状态。已安排老师的课程不能删除。</p>
      </div>
      <div class="actions">
        <button class="btn" type="button" @click="openTimetable"><Icon name="cal" />课表</button>
        <router-link v-if="!schoolAccount" class="btn" to="/categories"><Icon name="folder" />课程分类</router-link>
        <button class="btn primary" @click="openForm()">+ 新增课程</button>
      </div>
    </div>
    <PageLoad
      :loading="loading"
      :ready="ready"
      :error="error"
      :columns="schoolAccount ? 8 : 11"
      kpis
      filters
      @retry="load"
    >
    <div class="course-kpis">
      <article v-for="item in summary" :key="item.label" class="card course-kpi">
        <span :class="['kpi-icon', item.tone]"><Icon :name="item.icon" /></span>
        <div>
          <small>{{ item.label }}</small>
          <strong>{{ item.value }} 门课程</strong>
        </div>
      </article>
    </div>
    <div class="course-filters">
      <label class="field search-field">
        <Icon name="search" />
        <input v-model="keyword" placeholder="搜索课程名称" @keyup.enter="reload" />
      </label>
      <label class="field pick">
        <select v-model="status">
          <option value="">全部状态</option>
          <option value="1">上架</option>
          <option value="0">下架</option>
        </select>
        <Icon name="chevron" />
      </label>
      <label class="field pick">
        <select v-model="isFree">
          <option value="">全部价格</option>
          <option value="1">免费</option>
          <option value="0">付费</option>
        </select>
        <Icon name="chevron" />
      </label>
      <label class="field pick">
        <select v-model="categoryId">
          <option value="">全部分类</option>
          <option v-for="item in categories" :key="item.id" :value="String(item.id)">{{ item.name }}</option>
        </select>
        <Icon name="chevron" />
      </label>
      <label class="field pick">
        <select v-model="semesterFilter" @change="onSemesterFilterChange">
          <option value="current">当前学期</option>
          <option v-for="item in semesters" :key="item.id" :value="`id:${item.id}`">
            {{ semesterOptionLabel(item) }}
          </option>
          <option value="history">历史学期（汇总）</option>
          <option value="all">全部课程</option>
        </select>
        <Icon name="chevron" />
      </label>
      <button class="btn" type="button" @click="resetFilters">重置</button>
      <button class="btn primary" type="button" @click="reload"><Icon name="search" />搜索</button>
      <button class="btn danger" :disabled="!selected.length" @click="askRemoveSelected">批量删除{{ selected.length ? `（${selected.length}）` : '' }}</button>
      <button class="btn" type="button" @click="openGenerate">批量生成</button>
    </div>
    <p v-if="notice" class="ok-tip">{{ notice }}</p>
    <div v-if="selected.length" class="batch-bar">
      <strong>已选择 {{ selected.length }} 门课程</strong>
      <button class="btn" type="button" @click="openBatchGrade">批量设置年级</button>
      <button class="btn" type="button" @click="openBatchCategory">批量设置分类</button>
      <button class="btn" type="button" @click="openBatchStatus">批量设置状态</button>
      <button class="btn" type="button" @click="doBatchCopy">批量复制副本</button>
      <button class="btn primary" type="button" @click="openCopySemester">复制到学期</button>
      <button class="btn" type="button" @click="selected = []">取消选择</button>
    </div>
    <article class="card">
      <table>
        <thead>
          <tr><th class="check-col"><input type="checkbox" :checked="allChecked" :disabled="!result.list.length" @change="toggleAll" /></th><th>课程</th><th>年级</th><th>分类</th><th>老师</th><th>学期</th><th v-if="!schoolAccount">校企业</th><th>校方价格</th><th v-if="!schoolAccount">课时费</th><th>状态</th><th class="col-actions">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="item in result.list" :key="item.id">
            <td class="check-col"><input type="checkbox" :checked="selected.includes(item.id)" @change="toggle(item)" /></td>
            <td>
              <div class="course-cell"><span class="thumb">课</span><span>{{ item.title }}</span></div>
            </td>
            <td class="cell-edit">
              <GradePicker :model-value="item.gradeLabel || ''" @change="(v) => saveQuick(item, { gradeLabel: v })" />
            </td>
            <td class="cell-edit">
              <select class="inline-select" :value="item.categoryId" @change="saveQuick(item, { categoryId: Number($event.target.value) })">
                <option v-for="cat in categories" :key="cat.id" :value="cat.id">{{ cat.name }}</option>
              </select>
            </td>
            <td v-if="schoolAccount">{{ rowTeacherName(item) || '未安排' }}</td>
            <td v-else class="cell-edit teacher-cell">
              <SearchSelect
                :model-value="item.teacherId ? String(item.teacherId) : ''"
                :options="teacherOptions"
                :placeholder="rowTeacherName(item) || (item.organizationId ? '机构承接' : '未安排')"
                search-placeholder="搜索姓名、工号或手机号"
                empty-text="没有匹配的认证老师"
                allow-empty
                :empty-label="item.organizationId ? '机构承接（不可抢课）' : '未安排（可抢课）'"
                @change="(value) => askRowTeacher(item, value)"
              />
              <router-link v-if="item.teacher?.id" class="teacher-go" :to="`/faculty/${item.teacher.id}`" title="老师详情">›</router-link>
            </td>
            <td>{{ termLabel(item.activeSemester) }}</td>
            <td v-if="!schoolAccount">{{ item.owner?.name || '—' }}</td>
            <td>{{ item.isFree ? '免费' : money(item.price) }}</td>
            <td v-if="!schoolAccount">{{ item.sessionFee == null ? '—' : money(item.sessionFee) }}</td>
            <td class="cell-edit">
              <select class="inline-select" :value="item.status" @change="saveQuick(item, { status: Number($event.target.value) })">
                <option :value="1">上架</option>
                <option :value="0">下架</option>
              </select>
            </td>
            <td class="col-actions">
              <div class="row-actions">
                <ActionBtn
                  v-if="!schoolAccount && item._count?.sessions"
                  icon="cal"
                  tip="已排课"
                  tone="plan"
                  @click="openPlan(item)"
                />
                <ActionBtn
                  v-else-if="!schoolAccount"
                  icon="cal"
                  tip="未排课，去排课"
                  tone="wait"
                  @click="goSchedule(item)"
                />
                <ActionBtn
                  v-if="!item.organizationId"
                  icon="link"
                  tip="复制抢课链接"
                  @click="copyGrabLink(item)"
                />
                <ActionBtn icon="refresh" tip="延续学期" @click="openContinue(item)" />
                <ActionBtn icon="pencil" tip="编辑" @click="openForm(item)" />
                <ActionBtn
                  icon="trash"
                  tip="删除"
                  tone="danger"
                  :disabled="!!item.teacherId"
                  disabled-tip="已安排老师，不能删除"
                  @click="askRemove(item)"
                />
              </div>
            </td>
          </tr>
          <tr v-if="!result.list.length">
            <td :colspan="schoolAccount ? 7 : 9">
              <div class="course-empty">
                <Icon name="search" />
                <strong>暂无课程</strong>
                <p>还没有创建任何课程，点击右上角「新增课程」开始吧</p>
                <button class="btn primary" type="button" @click="openForm()">+ 新增课程</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <Pager :page="result.pagination.page" :total-pages="result.pagination.totalPages" :total="result.pagination.total" :page-size="pageSize" :sizes="[10, 20, 50]" @change="changePage" @size="changeSize" />
    </article>
    </PageLoad>

    <PageModal
      :open="timetableOpen"
      title="月课表"
      desc="按月份查看课程安排。勾选课程后，月历和导出都只包含这些课。"
      icon="cal"
      size="plan"
      @close="timetableOpen = false"
    >
      <div class="tt-bar">
        <button class="btn" type="button" @click="shiftTimetable(-1)">上月</button>
        <input v-model="timetableMonth" type="month" @change="loadTimetable" />
        <button class="btn" type="button" @click="shiftTimetable(1)">下月</button>
        <span class="muted">{{ visibleTimetableSessions.length }} 节</span>
        <button class="btn primary" type="button" :disabled="timetableExporting" @click="exportTimetable">
          {{ timetableExporting ? '导出中…' : '导出 Excel' }}
        </button>
      </div>
      <div v-if="timetableCourses.length" class="tt-courses">
        <label class="tt-course all">
          <input type="checkbox" :checked="allTimetableCourses" @change="toggleAllTimetableCourses" />
          <span>全部课程</span>
        </label>
        <label v-for="course in timetableCourses" :key="course.id" class="tt-course" :class="{ on: coursePicked(course.id) }">
          <input type="checkbox" :checked="coursePicked(course.id)" @change="toggleTimetableCourse(course.id)" />
          <span>{{ course.title }}</span>
          <small v-if="course.school">{{ course.school }}</small>
        </label>
      </div>
      <p v-if="timetableError" class="error">{{ timetableError }}</p>
      <div v-else-if="timetableLoading" class="muted">加载中…</div>
      <div v-else class="tt-board">
        <div class="tt-head">
          <span v-for="name in ['周一', '周二', '周三', '周四', '周五', '周六', '周日']" :key="name">{{ name }}</span>
        </div>
        <div class="tt-grid">
          <div
            v-for="day in timetableDays"
            :key="day.date"
            class="tt-day"
            :class="{ out: !day.inMonth, weekend: day.weekend, empty: day.inMonth && !day.items.length }"
          >
            <strong>{{ day.day }}</strong>
            <div v-for="item in day.items" :key="item.id" class="tt-item" :class="item.status">
              <b>{{ item.startTime }}<template v-if="item.endTime">-{{ String(item.endTime).slice(0, 5) }}</template></b>
              <span>{{ item.course?.title || '课程' }}</span>
              <small>{{ [item.course?.school, item.teacherName].filter(Boolean).join(' · ') || item.label }}</small>
            </div>
          </div>
        </div>
      </div>
    </PageModal>

    <PageModal
      :open="!!form"
      size="wide"
      @close="form = null"
    >
      <template #title>
        <div class="course-head-main">
          <span class="course-mark"><Icon name="book" /></span>
          <div>
            <h3>{{ form.id ? '编辑课程' : '新增课程' }}</h3>
            <p>{{ form.id ? '修改课程信息，设置课程内容与授课安排' : '创建新的课程信息，设置课程内容与授课安排' }}</p>
          </div>
        </div>
      </template>
      <form id="course-form" class="form course-form" @submit.prevent="save">
        <div class="course-sec blue"><i></i><Icon name="clock" /><span>基础信息</span></div>
        <div class="course-grid">
          <label class="course-field">
            <span>课程名称<em>*</em></span>
            <div class="course-control">
              <Icon name="book" />
              <input v-model="form.title" placeholder="请输入课程名称" required />
            </div>
          </label>
          <label class="course-field">
            <span>课程分类<em>*</em></span>
            <div class="course-control">
              <Icon name="layers" />
              <select v-model.number="form.categoryId" required>
                <option disabled value="">请选择</option>
                <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
              </select>
              <Icon name="chevron" />
            </div>
          </label>
          <label class="course-field">
            <span>难度等级<em>*</em></span>
            <div class="course-control">
              <Icon name="signal" />
              <select v-model="form.level" required>
                <option value="beginner">入门</option>
                <option value="intermediate">进阶</option>
                <option value="advanced">高级</option>
              </select>
              <Icon name="chevron" />
            </div>
          </label>
          <label class="course-field">
            <span>校方价格<em>*</em></span>
            <div class="course-control">
              <b class="yen">¥</b>
              <input v-model="form.price" type="number" min="0" step="0.01" placeholder="请输入校方价格" required />
              <em class="unit">元/课时</em>
            </div>
          </label>
          <label v-if="!schoolAccount" class="course-field">
            <span>课时费<em>*</em></span>
            <div class="course-control">
              <b class="yen">¥</b>
              <input v-model="form.sessionFee" type="number" min="0" step="0.01" placeholder="请输入教师结算费用" required />
              <em class="unit">元/课时</em>
            </div>
            <small class="region-note">教师所得。机构分佣在机构设置；平台利润 = 校方价格 − 课时费 − 分佣。</small>
          </label>
          <label class="course-field">
            <span>开抢时间</span>
            <div class="course-control">
              <Icon name="clock" />
              <input v-model="form.grabAt" type="datetime-local" />
            </div>
            <small class="region-note">不填则认证并签合同后即可抢。到点前小程序按钮显示倒计时，老师可写入日历提醒。</small>
          </label>
          <label class="course-field">
            <span>课程封面</span>
            <button class="cover-box" type="button" @click="pickCover">
              <img v-if="form.cover" :src="form.cover" alt="" />
              <span v-else>
                <Icon name="image" />
                <strong>点击上传课程封面</strong>
                <small>支持 jpg、png 格式，建议尺寸 750 × 420</small>
              </span>
            </button>
            <input ref="coverInput" class="cover-file" type="file" accept="image/jpeg,image/png" @change="onCover" />
          </label>
        </div>

        <div class="course-sec green"><i></i><Icon name="cal" /><span>授课信息</span></div>
        <div class="course-grid">
          <label class="course-field">
            <span>学校</span>
            <div class="course-control">
              <Icon name="building" />
              <select v-model="form.schoolId" @change="pickSchool">
                <option value="">请选择学校</option>
                <option v-for="item in schools" :key="item.id" :value="String(item.id)">{{ item.name }}</option>
              </select>
              <Icon name="chevron" />
            </div>
            <small v-if="form.schoolId" class="region-note">已记录 {{ form.province || '未设置省份' }} · {{ form.city || '未设置城市' }}</small>
          </label>
          <label class="course-field">
            <span>教室</span>
            <div class="course-control">
              <Icon name="pin" />
              <input v-model="form.classroom" placeholder="请输入教室名称" />
            </div>
          </label>
          <label class="course-field">
            <span>年级（可选）</span>
            <div class="course-control grade-field-wrap">
              <GradePicker v-model="form.gradeLabel" placeholder="点击设置年级" />
            </div>
          </label>
          <label v-if="!schoolAccount" class="course-field">
            <span>所属校企业</span>
            <div class="course-control">
              <Icon name="building" />
              <select v-model="form.ownerId">
                <option value="">不分配</option>
                <option v-for="item in schoolAccounts" :key="item.id" :value="String(item.id)">{{ item.name }} · {{ item.username }}</option>
              </select>
              <Icon name="chevron" />
            </div>
          </label>
          <label class="course-field">
            <span>安排老师</span>
            <div class="course-control">
              <Icon name="user" />
              <div class="select-search" ref="teacherBox">
                <button type="button" class="select-search-trigger" @click="toggleTeacherMenu">
                  <span>{{ pickedLabel }}</span>
                  <Icon name="chevron" />
                </button>
              </div>
            </div>
          </label>
        </div>
        <div class="course-note">
          <Icon name="info" />
          <span>上课时间不在这里填。一门课每周可以上多节，到学期排课里生成时再设置。</span>
        </div>

        <div class="course-sec orange"><i></i><Icon name="pencil" /><span>课程简介</span></div>
        <label class="course-field">
          <span>课程简介</span>
          <div class="course-area">
            <Icon name="pencil" />
            <textarea v-model="form.description" maxlength="500" placeholder="请输入课程简介、课程目标、适合人群等信息..."></textarea>
            <small>{{ descriptionCount }}/500</small>
          </div>
        </label>

        <div class="course-sec slate"><i></i><Icon name="gear" /><span>其他设置</span></div>
        <div class="course-settings">
          <div>
            <span>课程状态</span>
            <div class="set-line">
              <button class="switch" :class="{ on: form.published }" type="button" @click="form.published = !form.published" :aria-pressed="form.published"></button>
              <div>
                <strong>{{ form.published ? '启用' : '停用' }}</strong>
                <small>关闭后，课程将不在前台显示</small>
              </div>
            </div>
          </div>
          <label>
            <span>允许报名</span>
            <div class="set-line">
              <input v-model="form.allowEnroll" type="checkbox" />
              <div>
                <strong>允许报名</strong>
                <small>教师可申请/抢课</small>
              </div>
            </div>
          </label>
          <label>
            <span>推荐课程</span>
            <div class="set-line">
              <input v-model="form.isRecommend" type="checkbox" />
              <div>
                <strong>推荐课程</strong>
                <small>在课程列表中优先展示</small>
              </div>
            </div>
          </label>
        </div>
        <p v-if="formError" class="error">{{ formError }}</p>
      </form>
      <template #footer>
        <button class="btn" type="button" @click="form = null">取消</button>
        <button class="btn primary" type="submit" form="course-form" :disabled="saving"><Icon name="check" />{{ saving ? '保存中' : '保存' }}</button>
      </template>
    </PageModal>
    <Confirm :open="!!pending.length" :message="confirmText" @cancel="pending = []" @ok="remove" />

    <PageModal :open="!!genForm" title="批量生成课程" icon="layers" @close="genForm = null">
      <form class="form" @submit.prevent="doGenerate">
        <p class="muted">按年级自动生成多门课程，例如「数学思维-一年级」…「数学思维-六年级」。生成后可在表格内继续改。</p>
        <label>课程名称前缀<input v-model="genForm.title" required placeholder="如：数学思维" /></label>
        <label>分类
          <select v-model.number="genForm.categoryId" required>
            <option disabled value="">请选择</option>
            <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <label>校方价格<input v-model="genForm.price" type="number" min="0" step="0.01" required /></label>
        <label v-if="!schoolAccount">课时费<input v-model="genForm.sessionFee" type="number" min="0" step="0.01" /></label>
        <div>
          <span class="muted" style="display:block;margin-bottom:6px">年级范围</span>
          <GradePicker v-model="genForm.gradeLabel" placeholder="选择年级或范围" />
        </div>
        <p v-if="genError" class="error">{{ genError }}</p>
        <div class="form-actions">
          <button class="btn primary" type="submit" :disabled="genSaving">{{ genSaving ? '生成中' : '生成课程' }}</button>
          <button class="btn" type="button" @click="genForm = null">取消</button>
        </div>
      </form>
    </PageModal>

    <PageModal :open="!!batchGrade" title="批量设置年级" @close="batchGrade = null">
      <div class="form">
        <p class="muted">将应用到已选的 {{ selected.length }} 门课程</p>
        <GradePicker v-model="batchGrade.value" placeholder="选择年级" />
        <div class="form-actions">
          <button class="btn primary" type="button" @click="applyBatchGrade">确定</button>
          <button class="btn" type="button" @click="batchGrade = null">取消</button>
        </div>
      </div>
    </PageModal>

    <PageModal :open="!!batchCategory" title="批量设置分类" size="narrow" @close="batchCategory = null">
      <div class="form">
        <p class="muted">将应用到已选的 {{ selected.length }} 门课程</p>
        <label>分类
          <select v-model.number="batchCategory.value">
            <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <div class="form-actions">
          <button class="btn primary" type="button" @click="applyBatchCategory">确定</button>
          <button class="btn" type="button" @click="batchCategory = null">取消</button>
        </div>
      </div>
    </PageModal>

    <PageModal :open="!!batchStatus" title="批量设置状态" size="narrow" @close="batchStatus = null">
      <div class="form">
        <p class="muted">将应用到已选的 {{ selected.length }} 门课程</p>
        <label>状态
          <select v-model.number="batchStatus.value">
            <option :value="1">上架</option>
            <option :value="0">下架</option>
          </select>
        </label>
        <div class="form-actions">
          <button class="btn primary" type="button" @click="applyBatchStatus">确定</button>
          <button class="btn" type="button" @click="batchStatus = null">取消</button>
        </div>
      </div>
    </PageModal>

    <Teleport to="body">
      <div v-if="form && teacherOpen" ref="teacherMenu" class="select-search-menu" :style="menuStyle">
        <input v-model="teacherQuery" placeholder="搜索姓名、工号或手机号" autocomplete="off" />
        <div class="select-search-list">
          <button type="button" :class="{ on: !form.teacherId }" @mousedown.prevent="pickTeacher(null)">{{ form.organizationId ? '机构承接（不可抢课）' : '未安排（可抢课）' }}</button>
          <button
            v-for="item in filteredTeachers"
            :key="item.id"
            type="button"
            :class="{ on: String(item.id) === form.teacherId }"
            @mousedown.prevent="pickTeacher(item)"
          >{{ teacherLabel(item) }}</button>
          <p v-if="!filteredTeachers.length" class="combo-empty">没有认证通过的老师</p>
        </div>
        <p v-if="missingTeacher" class="combo-empty warn">当前老师未认证，请重新选择</p>
      </div>
    </Teleport>

    <PageModal
      :open="!!plan"
      size="plan"
      :close-on-backdrop="!planSyncBusy"
      @close="requestClosePlan"
    >
      <template #title>
        <div class="row-between" style="width:100%;gap:12px;align-items:flex-start">
          <div>
            <h3>{{ plan.course.title }}</h3>
            <p class="muted">点课次块选中，Ctrl/⌘+C 复制 · 点日期后 Ctrl/⌘+V 粘贴 · Delete 删除。同一天同一时间段只能有一节。本地先改，后台静默同步。</p>
          </div>
          <div class="plan-head-actions">
            <span class="plan-sync-tag" :class="planSyncTone">{{ planSyncLabel }}</span>
            <button
              v-if="!planEnded"
              class="btn"
              type="button"
              :disabled="!canCopyPlan"
              @click="copyPlanSlots"
            >复制{{ planClipboardCount ? `（${planClipboardCount}）` : '' }}</button>
            <button
              v-if="!planEnded"
              class="btn"
              type="button"
              :disabled="!canPastePlan"
              @click="pastePlanSlots"
            >粘贴</button>
            <button
              v-if="!planEnded"
              class="btn danger"
              type="button"
              :disabled="!selectedSessionIds.length"
              @click="deleteSelectedSessions"
            >删除</button>
            <button v-if="!planEnded" class="btn primary" type="button" @click="openQuick">快捷生成</button>
          </div>
        </div>
      </template>
      <div class="form" tabindex="0" @keydown="onPlanKeydown">
        <label v-if="plan.semesters.length > 1">学期
          <select v-model="planSemesterId" @change="focusPlanMonth">
            <option v-for="item in plan.semesters" :key="item.id" :value="item.id">{{ item.label }} {{ item.name }}</option>
          </select>
        </label>
        <div class="cal-nav">
          <button type="button" class="btn" @click="shiftPlanMonth(-1)">上个月</button>
          <strong class="plan-month">{{ planYear }}年{{ planMonth }}月</strong>
          <button type="button" class="btn" @click="shiftPlanMonth(1)">下个月</button>
        </div>
        <p v-if="planEnded" class="muted">这个学期已结束，课表只读。</p>
        <p v-else class="muted plan-clip-tip">
          <template v-if="selectedSessionIds.length">已选 {{ selectedSessionIds.length }} 节 · </template>
          <template v-if="pasteDate">目标日 {{ pasteDate }}</template>
          <template v-else>点课次块选中，点日期设目标日</template>
          <template v-if="planClipboard.length"> · 已复制 {{ planClipboard.length }} 个时间</template>
        </p>
        <div class="cal-week"><span v-for="name in weekNames.slice(1)" :key="name">{{ name }}</span></div>
        <div class="cal-grid">
          <div
            v-for="cell in planCells"
            :key="cell.key"
            class="cal-cell plan-cell"
            :class="{
              empty: cell.empty,
              weekend: cell.weekend,
              holiday: cell.holiday,
              off: cell.inTerm === false,
              on: !cell.empty && cell.date === pasteDate,
            }"
            @click="selectPasteDay(cell)"
          >
            <b v-if="!cell.empty">{{ cell.day }}</b>
            <button
              v-for="item in cell.sessions"
              :key="item.id"
              type="button"
              class="cal-chip"
              :class="{
                on: selectedSessionIds.includes(item.id),
                pending: isLocalSession(item.id),
                fail: sessionSyncFailed(item.id),
              }"
              :disabled="planEnded"
              @click.stop="toggleSessionSelect(item, $event)"
              @dblclick.stop="openSession(item)"
            >{{ item.startTime }}{{ item.endTime ? `-${item.endTime}` : '' }}</button>
            <button
              v-if="!cell.empty && !planEnded && cell.inTerm !== false"
              type="button"
              class="cal-add"
              @click.stop="openAdd(cell.date)"
            >+</button>
          </div>
        </div>
        <p v-if="planError" class="error">{{ planError }}</p>
      </div>
    </PageModal>

    <PageModal
      :open="!!quickForm"
      :title="plan?.course?.title ? `快捷生成「${plan.course.title}」` : '快捷生成'"
      @close="quickForm = null"
    >
      <form class="form" @submit.prevent="runQuick">
        <p class="muted">按下面的每周时间继续排。没改过的生成课次会按新时间重排，单独改过的课次会保留。</p>
        <label>生成次数<input v-model.number="quickForm.count" type="number" min="1" max="200" required /></label>
        <div v-for="(slot, index) in quickForm.slots" :key="index" class="slot-row">
          <label>星期
            <select v-model="slot.weekday">
              <option v-for="day in 5" :key="day" :value="String(day)">{{ weekNames[day] }}</option>
            </select>
          </label>
          <label>开始<input v-model="slot.startTime" type="time" required /></label>
          <label>结束<input v-model="slot.endTime" type="time" /></label>
          <button class="btn" type="button" :disabled="quickForm.slots.length === 1" @click="quickForm.slots.splice(index, 1)">删除</button>
        </div>
        <button class="btn" type="button" @click="quickForm.slots.push({ weekday: '3', startTime: '19:00', endTime: '20:00' })">再加一节</button>
        <p v-if="planError" class="error">{{ planError }}</p>
        <div class="form-actions">
          <button class="btn primary" type="submit" :disabled="planSaving">{{ planSaving ? '生成中' : '按次数生成' }}</button>
          <button class="btn" type="button" @click="quickForm = null">取消</button>
        </div>
      </form>
    </PageModal>
    <PageModal
      :open="!!sessionForm"
      size="narrow"
      :title="sessionForm?.id ? '调整这一节' : '加一节'"
      @close="sessionForm = null"
    >
      <form class="form" @submit.prevent="saveSession">
        <label>日期<input v-model="sessionForm.date" type="date" required /></label>
        <div class="form-row">
          <label>开始<input v-model="sessionForm.startTime" type="time" required /></label>
          <label>结束<input v-model="sessionForm.endTime" type="time" /></label>
        </div>
        <p v-if="sessionError" class="error">{{ sessionError }}</p>
        <div class="form-actions">
          <button class="btn primary" type="submit" :disabled="planSaving">保存</button>
          <button v-if="sessionForm.id" class="btn danger" type="button" :disabled="planSaving" @click="removeSession">删除这一节</button>
        </div>
      </form>
    </PageModal>
    <PageModal
      :open="!!continueForm"
      size="narrow"
      title="延续到新学期"
      @close="continueForm = null"
    >
      <form class="form" @submit.prevent="saveContinue">
        <p class="muted">
          「{{ continueForm.title }}」会挂到目标学期；上学期课次仍按学期保留可查。
          默认<strong>不绑老师、下架不进大厅</strong>，课表需在学期排课里重新配置。
          <template v-if="continueForm.organizationId">本课已分配机构，清空老师后仍不可抢课，需后台安排。</template>
        </p>
        <label>目标学期
          <select v-model="continueForm.semesterId" required>
            <option value="">请选择</option>
            <option v-for="item in semesters.filter((row) => row.phase !== 'ended')" :key="item.id" :value="String(item.id)">
              {{ item.label }} {{ item.name }}
            </option>
          </select>
        </label>
        <label class="check-line">
          <input v-model="continueForm.clearTeacher" type="checkbox" />
          <span>{{ continueForm.organizationId ? '清空老师（机构承接，不可抢课）' : '清空老师（默认）' }}</span>
        </label>
        <label v-if="!continueForm.clearTeacher">指定老师
          <select v-model="continueForm.teacherId">
            <option value="">沿用原老师</option>
            <option v-for="item in teachers" :key="item.id" :value="String(item.id)">{{ teacherLabel(item) }}</option>
          </select>
        </label>
        <label class="check-line">
          <input v-model="continueForm.publish" type="checkbox" />
          <span>立即上架（不勾选则默认下架，不进课程大厅）</span>
        </label>
        <label>开抢时间（可选）<input v-model="continueForm.grabAt" type="datetime-local" /></label>
        <p v-if="continueError" class="error">{{ continueError }}</p>
        <div class="form-actions">
          <button class="btn primary" type="submit" :disabled="continueSaving">{{ continueSaving ? '处理中' : '确认延续' }}</button>
          <button class="btn" type="button" @click="continueForm = null">取消</button>
        </div>
      </form>
    </PageModal>
    <PageModal
      :open="!!copySemesterForm"
      size="narrow"
      title="复制到学期"
      @close="copySemesterForm = null"
    >
      <form v-if="copySemesterForm" class="form" @submit.prevent="saveCopySemester">
        <p class="muted">
          将已选 {{ selected.length }} 门课挂到目标学期：不绑老师、默认下架，不复制课表（需重新排课）。上学期课次保留。
        </p>
        <label>目标学期
          <select v-model="copySemesterForm.semesterId" required>
            <option value="">请选择</option>
            <option v-for="item in semesters.filter((row) => row.phase !== 'ended')" :key="item.id" :value="String(item.id)">
              {{ item.label }} {{ item.name }}
            </option>
          </select>
        </label>
        <p v-if="copySemesterError" class="error">{{ copySemesterError }}</p>
        <div class="form-actions">
          <button class="btn primary" type="submit" :disabled="copySemesterSaving">{{ copySemesterSaving ? '处理中' : '确认复制' }}</button>
          <button class="btn" type="button" @click="copySemesterForm = null">取消</button>
        </div>
      </form>
    </PageModal>
    <TeacherChangeDialog
      :open="!!teacherChange"
      :items="teacherChange?.items || []"
      :saving="saving"
      :error="teacherChange?.error || ''"
      @close="teacherChange = null"
      @confirm="confirmTeacherChange"
    />
  </section>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, getProfile } from '../api';
import { money } from '../format';
import Pager from '../components/Pager.vue';
import Confirm from '../components/Confirm.vue';
import Icon from '../components/Icon.vue';
import ActionBtn from '../components/ActionBtn.vue';
import PageModal from '../components/PageModal.vue';
import PageLoad from '../components/PageLoad.vue';
import GradePicker from '../components/GradePicker.vue';
import SearchSelect from '../components/SearchSelect.vue';
import TeacherChangeDialog from '../components/TeacherChangeDialog.vue';
import { usePageLoad } from '../composables/usePageLoad';
import { notifyFinanceChanged } from '../composables/useFinanceLive';
import { parseGrades } from '../grades';
import { notify } from '../notify';

const router = useRouter();
const schoolAccount = getProfile()?.role === 'school';
const schoolAccounts = ref([]);
const weekNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

const keyword = ref('');
const status = ref('');
const isFree = ref('');
const page = ref(1);
const pageSize = ref(10);
const categoryId = ref('');
const semesterFilter = ref('current');
const semesterScope = ref('current');
const semesterId = ref('');
const { loading, ready, error, run } = usePageLoad();
let planPageActivated = false;
const notice = ref('');
const timetableOpen = ref(false);
const timetableMonth = ref('');
const timetableSessions = ref([]);
const timetableLoading = ref(false);
const timetableExporting = ref(false);
const timetableError = ref('');
const timetablePickAll = ref(true);
const timetablePicked = ref([]);
const continueForm = ref(null);
const continueError = ref('');
const continueSaving = ref(false);
const copySemesterForm = ref(null);
const copySemesterError = ref('');
const copySemesterSaving = ref(false);
const semesters = ref([]);
const form = ref(null);
const pending = ref([]);
const selected = ref([]);
const formError = ref('');
const saving = ref(false);
const categories = ref([]);
const teachers = ref([]);
const schools = ref([]);
const teacherQuery = ref('');
const teacherOpen = ref(false);
const teacherBox = ref(null);
const teacherMenu = ref(null);
const menuStyle = ref({});
const coverInput = ref(null);
function teacherLabel(item) {
  if (!item) return '';
  const name = item.realName || item.nickname || `教师${item.id}`;
  const extra = [item.teacherNo, item.phone].filter(Boolean).join(' · ');
  const base = extra ? `${name} · ${extra}` : name;
  return item.contractSigned ? base : `${base} · 未签合同(可预分配)`;
}
const filteredTeachers = computed(() => {
  const text = teacherQuery.value.trim().toLowerCase();
  if (!text) return teachers.value;
  return teachers.value.filter((item) => teacherLabel(item).toLowerCase().includes(text));
});
const pickedLabel = computed(() => {
  const selected = teachers.value.find((item) => String(item.id) === form.value?.teacherId);
  if (selected) return teacherLabel(selected);
  return form.value?.organizationId ? '机构承接（不可抢课）' : '未安排（可抢课）';
});
const missingTeacher = computed(() => {
  if (!form.value?.teacherId) return false;
  return !teachers.value.some((item) => String(item.id) === form.value.teacherId);
});
function pickTeacher(item) {
  if (!form.value) return;
  formError.value = '';
  if (item && !item.contractSigned) {
    formError.value = '该老师本学期合同未生效：将按预分配锁定，签完合同并审核通过后解锁时间安排。';
  }
  form.value.teacherId = item ? String(item.id) : '';
  teacherQuery.value = '';
  teacherOpen.value = false;
}
function placeTeacherMenu() {
  const el = teacherBox.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  menuStyle.value = {
    position: 'fixed',
    top: `${rect.bottom + 4}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
  };
}
function toggleTeacherMenu() {
  teacherOpen.value = !teacherOpen.value;
  teacherQuery.value = '';
  if (teacherOpen.value) nextTick(placeTeacherMenu);
}
function onTeacherPointer(event) {
  if (!teacherOpen.value) return;
  const target = event.target;
  if (teacherBox.value?.contains(target) || teacherMenu.value?.contains(target)) return;
  teacherOpen.value = false;
}
function syncTeacherQuery() {
  teacherQuery.value = '';
  teacherOpen.value = false;
}
const descriptionCount = computed(() => String(form.value?.description || '').length);
function pickSchool() {
  const item = schools.value.find((row) => String(row.id) === String(form.value?.schoolId));
  if (!form.value) return;
  form.value.school = item?.name || '';
  form.value.province = item?.province || '';
  form.value.city = item?.city || '';
}
function pickCover() {
  coverInput.value?.click();
}
function onCover(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !form.value) return;
  if (!['image/jpeg', 'image/png'].includes(file.type)) {
    formError.value = '封面只支持 jpg、png';
    return;
  }
  if (file.size > 1.5 * 1024 * 1024) {
    formError.value = '封面不能超过 1.5MB';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (form.value) form.value.cover = String(reader.result || '');
    formError.value = '';
  };
  reader.readAsDataURL(file);
}
const result = ref({ list: [], pagination: { page: 1, totalPages: 1, total: 0 }, stats: { all: 0, published: 0, unpublished: 0, free: 0, paid: 0 } });
const summary = computed(() => {
  const stats = result.value.stats || { all: 0, published: 0, unpublished: 0, free: 0, paid: 0 };
  return [
    { label: '全部课程', value: stats.all, icon: 'book', tone: 'blue' },
    { label: '上架课程', value: stats.published, icon: 'play', tone: 'green' },
    { label: '下架课程', value: stats.unpublished, icon: 'clock', tone: 'orange' },
    { label: '免费课程', value: stats.free, icon: 'folder', tone: 'violet' },
    { label: '付费课程', value: stats.paid, icon: 'receipt', tone: 'red' },
  ];
});

function toLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function blank() {
  return {
    id: null,
    title: '',
    categoryId: categories.value[0]?.id || '',
    price: '',
    originalPrice: '',
    sessionFee: '',
    grabAt: '',
    cover: '',
    level: 'beginner',
    school: '',
    schoolId: '',
    province: '',
    city: '',
    classroom: '',
    gradeLabel: '',
    teacherId: '',
    organizationId: null,
    ownerId: '',
    description: '',
    isFree: false,
    isRecommend: false,
    isHot: false,
    allowEnroll: true,
    published: true,
  };
}

function canDelete(item) {
  return !item.teacherId && !item._count?.orders && !item._count?.userCourses;
}
function lockReason(item) {
  if (item.teacherId) return '已安排老师，不能删除';
  if (item._count?.orders || item._count?.userCourses) return '已有订单或学习记录，不能删除';
  return '';
}
const selectable = computed(() => result.value.list.filter(canDelete));
const allChecked = computed(() => result.value.list.length > 0 && result.value.list.every((item) => selected.value.includes(item.id)));
const confirmText = computed(() => {
  if (pending.value.length === 1) return `确定删除「${pending.value[0].title}」？`;
  if (pending.value.length > 1) return `确定删除选中的 ${pending.value.length} 门课程？已安排老师的不会删除。`;
  return '';
});
function toggle(item) {
  selected.value = selected.value.includes(item.id)
    ? selected.value.filter((id) => id !== item.id)
    : [...selected.value, item.id];
}
function toggleAll(event) {
  const ids = result.value.list.map((item) => item.id);
  selected.value = event.target.checked
    ? [...new Set([...selected.value, ...ids])]
    : selected.value.filter((id) => !ids.includes(id));
}

const genForm = ref(null);
const genError = ref('');
const genSaving = ref(false);
const batchGrade = ref(null);
const batchCategory = ref(null);
const batchStatus = ref(null);

async function saveQuick(item, patch) {
  notice.value = '';
  try {
    await api.patchCourses({ ids: [item.id], ...patch });
    Object.assign(item, patch);
    if (patch.categoryId) {
      item.category = categories.value.find((c) => c.id === patch.categoryId) || item.category;
    }
    notice.value = '已保存';
  } catch (err) {
    error.value = err.message;
  }
}

function openGenerate() {
  genError.value = '';
  genForm.value = {
    title: '',
    categoryId: categories.value[0]?.id || '',
    price: '0',
    sessionFee: '',
    gradeLabel: '一年级、二年级、三年级、四年级、五年级、六年级',
    published: true,
    status: 1,
  };
}
async function doGenerate() {
  genError.value = '';
  const grades = parseGrades(genForm.value.gradeLabel);
  if (!grades.length) {
    genError.value = '请选择年级';
    return;
  }
  genSaving.value = true;
  try {
    const data = await api.generateCourses({
      title: genForm.value.title,
      categoryId: genForm.value.categoryId,
      price: genForm.value.price,
      sessionFee: genForm.value.sessionFee,
      grades,
      status: 1,
      published: true,
      allowEnroll: true,
    });
    genForm.value = null;
    notice.value = `已生成 ${data.count} 门课程`;
    await load();
  } catch (err) {
    genError.value = err.message;
  } finally {
    genSaving.value = false;
  }
}

function openBatchGrade() {
  batchGrade.value = { value: '' };
}
async function applyBatchGrade() {
  try {
    await api.patchCourses({ ids: selected.value, gradeLabel: batchGrade.value.value });
    batchGrade.value = null;
    notice.value = '年级已批量更新';
    await load();
  } catch (err) {
    error.value = err.message;
  }
}
function openBatchCategory() {
  batchCategory.value = { value: categories.value[0]?.id || '' };
}
async function applyBatchCategory() {
  try {
    await api.patchCourses({ ids: selected.value, categoryId: batchCategory.value.value });
    batchCategory.value = null;
    notice.value = '分类已批量更新';
    await load();
  } catch (err) {
    error.value = err.message;
  }
}
function openBatchStatus() {
  batchStatus.value = { value: 1 };
}
async function applyBatchStatus() {
  try {
    await api.patchCourses({ ids: selected.value, status: batchStatus.value.value });
    batchStatus.value = null;
    notice.value = '状态已批量更新';
    await load();
  } catch (err) {
    error.value = err.message;
  }
}
async function doBatchCopy() {
  if (!selected.value.length) return;
  try {
    const data = await api.copyCourses(selected.value);
    notice.value = `已复制 ${data.count} 门课程（默认下架）`;
    selected.value = [];
    await load();
  } catch (err) {
    error.value = err.message;
  }
}

function askRemoveSelected() {
  const items = result.value.list.filter((item) => selected.value.includes(item.id) && canDelete(item));
  if (!items.length) {
    error.value = '选中的课程中没有可删除项（已安排老师或已有订单的不能删）';
    return;
  }
  pending.value = items;
}
async function load() {
  await run(async () => {
    result.value = await api.courses({
      page: page.value,
      pageSize: pageSize.value,
      keyword: keyword.value,
      status: status.value,
      isFree: isFree.value,
      categoryId: categoryId.value,
      semesterScope: semesterScope.value,
      semesterId: semesterId.value || undefined,
    });
  });
}
function reload() { page.value = 1; load(); }
function semesterOptionLabel(item) {
  const season = item.season === 'spring' ? '春' : '秋';
  const short = `${String(item.year).slice(-2)}${season}`;
  return `${short} ${item.name || ''}${item.phase === 'active' ? ' · 进行中' : ''}`.trim();
}
function onSemesterFilterChange() {
  const value = semesterFilter.value;
  if (value === 'current' || value === 'history' || value === 'all') {
    semesterScope.value = value;
    semesterId.value = '';
  } else if (String(value).startsWith('id:')) {
    semesterScope.value = 'all';
    semesterId.value = String(value).slice(3);
  }
  reload();
}
function resetFilters() {
  keyword.value = '';
  status.value = '';
  isFree.value = '';
  categoryId.value = '';
  semesterFilter.value = 'current';
  semesterScope.value = 'current';
  semesterId.value = '';
  reload();
}
function termLabel(item) {
  if (!item) return '未挂学期';
  const season = item.season === 'spring' ? '春' : '秋';
  return `${String(item.year).slice(-2)}${season}`;
}
function openContinue(item) {
  continueError.value = '';
  const openId = result.value.openSemesterId || (semesters.value.find((row) => row.phase === 'active')?.id);
  continueForm.value = {
    id: item.id,
    title: item.title,
    organizationId: item.organizationId || null,
    semesterId: openId ? String(openId) : '',
    clearTeacher: true,
    publish: false,
    teacherId: '',
    grabAt: '',
  };
}
async function saveContinue() {
  if (!continueForm.value?.semesterId) {
    continueError.value = '请选择要延续到的学期';
    return;
  }
  continueSaving.value = true;
  continueError.value = '';
  try {
    await api.continueCourse(continueForm.value.id, {
      semesterId: Number(continueForm.value.semesterId),
      clearTeacher: !!continueForm.value.clearTeacher,
      publish: !!continueForm.value.publish,
      teacherId: continueForm.value.clearTeacher
        ? null
        : (continueForm.value.teacherId ? Number(continueForm.value.teacherId) : undefined),
      grabAt: continueForm.value.grabAt || null,
    });
    notice.value = continueForm.value.publish
      ? `「${continueForm.value.title}」已延续并上架`
      : `「${continueForm.value.title}」已延续到新学期（默认下架）`;
    continueForm.value = null;
    await load();
  } catch (err) {
    continueError.value = err.message;
  } finally {
    continueSaving.value = false;
  }
}
function openCopySemester() {
  if (!selected.value.length) return;
  copySemesterError.value = '';
  const openId = result.value.openSemesterId || (semesters.value.find((row) => row.phase === 'active')?.id);
  copySemesterForm.value = { semesterId: openId ? String(openId) : '' };
}
async function saveCopySemester() {
  if (!copySemesterForm.value?.semesterId) {
    copySemesterError.value = '请选择目标学期';
    return;
  }
  copySemesterSaving.value = true;
  copySemesterError.value = '';
  try {
    const data = await api.copyCoursesToSemester(selected.value, Number(copySemesterForm.value.semesterId));
    notice.value = `已复制 ${data.count} 门课到目标学期（不绑老师、默认下架）`;
    copySemesterForm.value = null;
    selected.value = [];
    await load();
  } catch (err) {
    copySemesterError.value = err.message;
  } finally {
    copySemesterSaving.value = false;
  }
}
function changePage(next) { page.value = next; load(); }
function changeSize(next) { pageSize.value = next; reload(); }

const teacherOrigin = ref(null);
const teacherChange = ref(null);

const teacherOptions = computed(() => teachers.value.map((item) => ({
  value: String(item.id),
  title: item.realName || item.nickname || `教师${item.id}`,
  hint: [item.teacherNo, item.phone, item.contractSigned ? '' : '未签合同(可预分配)'].filter(Boolean).join(' · '),
  search: teacherLabel(item),
})));
function teacherName(id) {
  if (!id) return '';
  const item = teachers.value.find((row) => Number(row.id) === Number(id));
  return item?.realName || item?.nickname || `老师 #${id}`;
}
function rowTeacherName(item) {
  return item.teacher ? (item.teacher.teacherCert?.realName || item.teacher.nickname || `老师 #${item.teacher.id}`) : '';
}
function changeNotice(change) {
  if (!change) return '已更换老师';
  const parts = [];
  if (change.moved) parts.push(`${change.moved} 节已上的课已按新安排改算`);
  if (change.kept) parts.push(`${change.kept} 节补记给原老师`);
  if (change.skippedLocked) parts.push(`${change.skippedLocked} 节已固定未改`);
  return parts.length ? `已更换老师：${parts.join('，')}` : '已更换老师，之后的课按新安排结算';
}
function askRowTeacher(item, value) {
  const next = value ? Number(value) : null;
  if ((item.teacherId || null) === next) return;
  teacherChange.value = {
    kind: 'row',
    courseId: item.id,
    teacherId: next,
    error: '',
    items: [{ courseId: item.id, title: item.title, fromName: rowTeacherName(item), toName: teacherName(next) }],
  };
}

function openForm(item) {
  formError.value = '';
  teacherOrigin.value = item?.teacherId || null;
  form.value = item
    ? {
        id: item.id,
        title: item.title,
        categoryId: item.categoryId,
        price: item.price,
        originalPrice: item.originalPrice ?? '',
        sessionFee: item.sessionFee ?? '',
        grabAt: toLocalInput(item.grabAt),
        cover: item.cover || '',
        level: item.level || 'beginner',
        school: item.school || '',
        schoolId: item.schoolId ? String(item.schoolId) : '',
        province: item.province || '',
        city: item.city || '',
        classroom: item.classroom || '',
        gradeLabel: item.gradeLabel || '',
        teacherId: item.teacherId ? String(item.teacherId) : '',
        organizationId: item.organizationId || null,
        ownerId: item.ownerId ? String(item.ownerId) : '',
        description: item.description || '',
        isFree: item.isFree,
        isRecommend: item.isRecommend,
        isHot: item.isHot,
        allowEnroll: item.teacherId ? true : item.seats !== 0,
        published: item.status === 1,
      }
    : blank();
  syncTeacherQuery();
}

async function save() {
  const teacherId = form.value.teacherId ? Number(form.value.teacherId) : null;
  const origin = teacherOrigin.value ? Number(teacherOrigin.value) : null;
  if (form.value.id && teacherId !== origin) {
    teacherChange.value = {
      kind: 'form',
      error: '',
      items: [{ courseId: form.value.id, title: form.value.title, fromName: teacherName(origin), toName: teacherName(teacherId) }],
    };
    return;
  }
  await persist();
}

async function confirmTeacherChange(from) {
  const state = teacherChange.value;
  if (!state) return;
  if (state.kind === 'form') {
    if (await persist(from)) teacherChange.value = null;
    else state.error = formError.value;
    return;
  }
  saving.value = true;
  state.error = '';
  try {
    const saved = await api.setCourseTeacher(state.courseId, { teacherId: state.teacherId, teacherFrom: from });
    notice.value = changeNotice(saved?.teacherChange);
    teacherChange.value = null;
    await load();
  } catch (err) {
    state.error = err.message;
  } finally {
    saving.value = false;
  }
}

async function persist(teacherFrom) {
  saving.value = true;
  formError.value = '';
  const body = {
    ...form.value,
    status: form.value.published ? 1 : 0,
    teacherId: form.value.teacherId ? Number(form.value.teacherId) : null,
    originalPrice: form.value.originalPrice === '' ? null : form.value.originalPrice,
    ownerId: schoolAccount ? undefined : (form.value.ownerId ? Number(form.value.ownerId) : null),
  };
  if (schoolAccount) {
    delete body.sessionFee;
  }
  if (teacherFrom) body.teacherFrom = teacherFrom;
  try {
    const wasEdit = !!form.value.id;
    const saved = wasEdit ? await api.updateCourse(form.value.id, body) : await api.createCourse(body);
    if (teacherFrom) notice.value = changeNotice(saved?.teacherChange);
    if (wasEdit) notifyFinanceChanged('course-fee');
    form.value = null;
    if (!wasEdit) page.value = 1;
    await load();
    return true;
  } catch (err) {
    formError.value = err.message;
    return false;
  } finally {
    saving.value = false;
  }
}

function askRemove(item) {
  if (!canDelete(item)) return;
  pending.value = [item];
}

async function remove() {
  const items = pending.value;
  if (!items.length) return;
  pending.value = [];
  error.value = '';
  try {
    const data = await api.deleteCourses(items.map((item) => item.id));
    selected.value = selected.value.filter((id) => !data.deleted.includes(id));
    await load();
    if (data.blocked?.length) {
      error.value = `已删除 ${data.deleted.length} 门，未删除：${data.blocked.map((item) => `${item.title}（${item.reason}）`).join('、')}`;
    }
  } catch (err) {
    error.value = err.message;
  }
}

const plan = ref(null);
const planSemesterId = ref(null);
const planYear = ref(0);
const planMonth = ref(0);
const planError = ref('');
const planSaving = ref(false);
const sessionForm = ref(null);
const sessionError = ref('');
const quickForm = ref(null);
/** 排课日历：选中的课次 id，用于复制/删除 */
const selectedSessionIds = ref([]);
/** 粘贴目标日期 YYYY-MM-DD */
const pasteDate = ref('');
/** 剪贴板：{ startTime, endTime }[] */
const planClipboard = ref([]);
/** 本地编辑 → 云端静默同步队列 */
const planSyncQueue = ref([]);
const planSyncRunning = ref(false);
/** 本地临时 id → 入库后的真实 id */
const planIdMap = new Map();
/** 每次本地改动 +1，用于丢弃过期的后台拉取结果 */
let planEditSeq = 0;
let planLocalSeq = 0;
let planSyncTimer = 0;
let planPullTimer = 0;

const planSemester = computed(() => plan.value?.semesters?.find((item) => item.id === planSemesterId.value) || plan.value?.semesters?.[0] || null);
const planEnded = computed(() => planSemester.value?.phase === 'ended');
const planClipboardCount = computed(() => planClipboard.value.length);
const planPendingCount = computed(() => planSyncQueue.value.filter((item) => item.status !== 'done').length);
const planFailedCount = computed(() => planSyncQueue.value.filter((item) => item.status === 'failed').length);
const planSyncBusy = computed(() => planSyncRunning.value || planPendingCount.value > 0);
const planSyncLabel = computed(() => {
  if (planFailedCount.value) return `同步失败 ${planFailedCount.value}`;
  if (planSyncRunning.value) return '正在同步…';
  if (planPendingCount.value) return `待同步 ${planPendingCount.value}`;
  return '已同步';
});
const planSyncTone = computed(() => {
  if (planFailedCount.value) return 'bad';
  if (planPendingCount.value || planSyncRunning.value) return 'wait';
  return 'ok';
});
const canCopyPlan = computed(() => {
  if (planEnded.value) return false;
  if (selectedSessionIds.value.length) return true;
  if (!pasteDate.value) return false;
  return (plan.value?.sessions || []).some(
    (item) => item.semesterId === planSemesterId.value && item.date === pasteDate.value && item.status === 'scheduled',
  );
});
const canPastePlan = computed(() => !planEnded.value && !!pasteDate.value && planClipboard.value.length > 0);
const planCells = computed(() => {
  const semester = planSemester.value;
  const year = planYear.value;
  const month = planMonth.value;
  if (!semester || !year) return [];
  const holidayMap = {};
  for (const item of plan.value?.holidays || []) {
    if (item.semesterId === semester.id) holidayMap[item.date] = item;
  }
  const sessionMap = {};
  for (const item of plan.value?.sessions || []) {
    if (item.semesterId !== semester.id) continue;
    if (!sessionMap[item.date]) sessionMap[item.date] = [];
    sessionMap[item.date].push(item);
  }
  const first = new Date(year, month - 1, 1);
  const lead = first.getDay() === 0 ? 6 : first.getDay() - 1;
  const count = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push({ key: `e${i}`, empty: true, sessions: [] });
  for (let day = 1; day <= count; day += 1) {
    const date = `${year}-${`${month}`.padStart(2, '0')}-${`${day}`.padStart(2, '0')}`;
    const jsDay = new Date(year, month - 1, day).getDay();
    const weekday = jsDay === 0 ? 7 : jsDay;
    cells.push({
      key: date,
      date,
      day,
      weekend: weekday >= 6,
      holiday: holidayMap[date] || null,
      inTerm: date >= semester.startDate && date <= semester.endDate,
      sessions: sessionMap[date] || [],
    });
  }
  return cells;
});

function isLocalSession(id) {
  return String(id || '').startsWith('tmp_');
}

function sessionSyncFailed(id) {
  return planSyncQueue.value.some((op) => op.status === 'failed' && (op.localId === id || op.serverId === id));
}

function weekdayOfDate(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  const js = d.getDay();
  return js === 0 ? 7 : js;
}

function hasSlotOnDate(date, startTime) {
  const start = String(startTime || '').slice(0, 5);
  return (plan.value?.sessions || []).some(
    (item) => item.semesterId === planSemesterId.value
      && item.date === date
      && String(item.startTime || '').slice(0, 5) === start
      && item.status !== 'cancelled'
      && item.status !== 'rescheduled',
  );
}

function nextTempId() {
  planLocalSeq += 1;
  return `tmp_${Date.now()}_${planLocalSeq}`;
}

function resolveSessionId(id) {
  return planIdMap.get(id) ?? id;
}

function isRunnableOp(op) {
  return op.status === 'pending' || op.status === 'failed';
}

/** 入队并合并：同一课次只保留最后一次改动，删除会吞掉未发出的修改 */
function enqueuePlanOp(op, flush = true) {
  planEditSeq += 1;
  let queue = planSyncQueue.value;
  if (op.type === 'update') {
    const prev = queue.find((item) => item.type === 'update' && item.serverId === op.serverId && item.status !== 'syncing');
    if (prev) {
      op = { ...op, payload: { ...prev.payload, ...op.payload } };
      queue = queue.filter((item) => item !== prev);
    }
  } else if (op.type === 'delete') {
    queue = queue.filter((item) => !(item.type === 'update' && item.serverId === op.serverId && item.status !== 'syncing'));
    if (queue.some((item) => item.type === 'delete' && item.serverId === op.serverId)) {
      planSyncQueue.value = queue;
      return;
    }
  }
  planSyncQueue.value = [...queue, {
    qid: nextTempId(),
    status: 'pending',
    error: '',
    attempts: 0,
    ...op,
  }];
  if (flush) flushPlanSync();
}

function removeSessionRow(id) {
  if (!plan.value) return;
  plan.value = {
    ...plan.value,
    sessions: (plan.value.sessions || []).filter((item) => item.id !== id),
  };
  selectedSessionIds.value = selectedSessionIds.value.filter((item) => item !== id);
}

/** 云端已有同日同时段的课（例如上次请求其实已成功），直接认领它 */
async function adoptExistingSession(courseId, payload) {
  const data = await api.coursePlan(courseId);
  const start = String(payload.startTime || '').slice(0, 5);
  const visible = new Set((plan.value?.sessions || []).map((item) => item.id));
  return (data.sessions || []).find((item) => item.date === payload.date
    && String(item.startTime || '').slice(0, 5) === start
    && (!payload.semesterId || item.semesterId === payload.semesterId)
    && !visible.has(item.id)) || null;
}

async function runPlanOp(courseId, op) {
  const sent = { ...(op.payload || {}) };
  if (op.type === 'create') {
    if (op.cancelled) return;
    let created;
    try {
      created = await api.createCourseSession(courseId, sent);
    } catch (err) {
      if (!/已经有课/.test(err?.message || '')) throw err;
      created = await adoptExistingSession(courseId, sent);
      if (!created) throw err;
      if ((created.endTime || null) !== (sent.endTime || null)) sent.endTime = created.endTime || null;
    }
    planIdMap.set(op.localId, created.id);
    if (op.cancelled) {
      // 请求途中界面已删掉这块：补一个删除
      enqueuePlanOp({ type: 'delete', serverId: created.id }, false);
      return;
    }
    replaceLocalSession(op.localId, created);
    if (JSON.stringify(op.payload) !== JSON.stringify(sent)) {
      // 请求途中界面又改过：以界面最新值再同步一次
      enqueuePlanOp({ type: 'update', serverId: created.id, payload: { ...op.payload } }, false);
    }
    return;
  }
  if (op.type === 'update') {
    try {
      await api.updateCourseSession(courseId, op.serverId, sent);
    } catch (err) {
      if (!/不存在/.test(err?.message || '')) throw err;
      removeSessionRow(op.serverId);
      notify.warn('该课次已在云端删除，已从日历移除');
    }
    return;
  }
  if (op.type === 'delete') {
    try {
      await api.deleteCourseSession(courseId, op.serverId);
    } catch (err) {
      if (!/不存在/.test(err?.message || '')) throw err;
    }
  }
}

function startPlanTimers() {
  stopPlanTimers();
  planSyncTimer = window.setInterval(() => {
    if (plan.value) flushPlanSync();
  }, 4000);
  planPullTimer = window.setInterval(() => {
    if (plan.value) softPullPlan();
  }, 20000);
}

function stopPlanTimers() {
  if (planSyncTimer) {
    clearInterval(planSyncTimer);
    planSyncTimer = 0;
  }
  if (planPullTimer) {
    clearInterval(planPullTimer);
    planPullTimer = 0;
  }
}

async function flushPlanSync() {
  if (planSyncRunning.value || !plan.value) return;
  if (!planSyncQueue.value.some(isRunnableOp)) return;
  const courseId = plan.value.course.id;
  planSyncRunning.value = true;
  try {
    while (plan.value?.course?.id === courseId) {
      const op = planSyncQueue.value.find(isRunnableOp);
      if (!op) break;
      op.status = 'syncing';
      op.attempts += 1;
      try {
        await runPlanOp(courseId, op);
        planSyncQueue.value = planSyncQueue.value.filter((item) => item.qid !== op.qid);
      } catch (err) {
        if (op.cancelled) {
          planSyncQueue.value = planSyncQueue.value.filter((item) => item.qid !== op.qid);
          continue;
        }
        const message = err?.message || '同步失败';
        const repeated = op.attempts > 1 && op.error === message;
        op.status = 'failed';
        op.error = message;
        if (!repeated) notify.error(`云端同步失败：${message}`);
        break;
      }
    }
  } finally {
    planSyncRunning.value = false;
  }
}

/** 等当前请求结束后把队列冲完；返回是否全部成功 */
async function drainPlanSync() {
  while (planSyncRunning.value) {
    await new Promise((resolve) => { setTimeout(resolve, 80); });
  }
  await flushPlanSync();
  return !planSyncQueue.value.length;
}

function replaceLocalSession(localId, created) {
  if (!plan.value) return;
  const rows = plan.value.sessions || [];
  plan.value = {
    ...plan.value,
    sessions: rows.map((item) => (item.id === localId
      // 时间字段以界面为准，其余取云端
      ? {
        ...item,
        ...created,
        id: created.id,
        date: item.date,
        startTime: item.startTime,
        endTime: item.endTime,
        weekday: item.weekday,
        _local: false,
      }
      : item)),
  };
  selectedSessionIds.value = selectedSessionIds.value.map((id) => (id === localId ? created.id : id));
  if (sessionForm.value?.id === localId) sessionForm.value = { ...sessionForm.value, id: created.id };
}

async function softPullPlan() {
  if (!plan.value || planSyncQueue.value.length || planSyncRunning.value) return;
  const seq = planEditSeq;
  const courseId = plan.value.course.id;
  try {
    const kept = planSemester.value;
    const data = await api.coursePlan(courseId);
    // 拉取期间界面有新改动：丢弃这份旧数据
    if (seq !== planEditSeq || planSyncQueue.value.length || planSyncRunning.value) return;
    if (plan.value?.course?.id !== courseId) return;
    if (kept && !data.semesters.some((item) => item.id === kept.id)) data.semesters.unshift(kept);
    plan.value = data;
    const alive = new Set((data.sessions || []).map((item) => item.id));
    selectedSessionIds.value = selectedSessionIds.value.filter((id) => alive.has(id));
    if (!planSemesterId.value) planSemesterId.value = data.semesters[0]?.id || kept?.id || null;
  } catch {
    // 静默拉取失败不打扰
  }
}

function goSchedule(item) {
  router.push({ path: '/term', query: { courseId: String(item.id) } });
}

async function copyGrabLink(item) {
  const url = `${window.location.origin}/m/course/${item.id}`;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const input = document.createElement('textarea');
      input.value = url;
      input.setAttribute('readonly', 'true');
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    error.value = '';
    notice.value = `已复制抢课链接：${url}`;
    setTimeout(() => {
      if (notice.value.startsWith('已复制')) notice.value = '';
    }, 2500);
  } catch {
    await notify.prompt({
      title: '复制抢课链接',
      message: '自动复制失败，请手动选中复制：',
      value: url,
      okText: '关闭',
      cancelText: '取消',
      required: false,
    });
  }
}

function focusPlanMonth() {
  const semester = planSemester.value;
  if (!semester) return;
  const today = new Date();
  const todayText = `${today.getFullYear()}-${`${today.getMonth() + 1}`.padStart(2, '0')}-${`${today.getDate()}`.padStart(2, '0')}`;
  const first = (plan.value?.sessions || []).find((item) => item.semesterId === semester.id);
  const anchor = todayText >= semester.startDate && todayText <= semester.endDate
    ? todayText
    : (first?.date || semester.startDate);
  const [year, month] = anchor.split('-').map(Number);
  planYear.value = year;
  planMonth.value = month;
}

function shiftPlanMonth(delta) {
  let year = planYear.value;
  let month = planMonth.value + delta;
  if (month < 1) { month = 12; year -= 1; }
  if (month > 12) { month = 1; year += 1; }
  planYear.value = year;
  planMonth.value = month;
}

async function openPlan(item) {
  planError.value = '';
  sessionForm.value = null;
  selectedSessionIds.value = [];
  pasteDate.value = '';
  planSyncQueue.value = [];
  planIdMap.clear();
  try {
    const data = await api.coursePlan(item.id);
    if (!data.scheduled) {
      goSchedule(item);
      return;
    }
    plan.value = data;
    const active = data.semesters.find((row) => row.phase === 'active') || data.semesters[0];
    planSemesterId.value = active?.id || null;
    focusPlanMonth();
    startPlanTimers();
  } catch (err) {
    error.value = err.message;
  }
}

function forceClosePlan() {
  stopPlanTimers();
  plan.value = null;
  sessionForm.value = null;
  quickForm.value = null;
  selectedSessionIds.value = [];
  pasteDate.value = '';
  planSyncQueue.value = [];
  planIdMap.clear();
  planError.value = '';
}

async function requestClosePlan() {
  if (!plan.value) return;
  if (planPendingCount.value) {
    const failed = planFailedCount.value;
    const ok = await notify.confirm({
      title: failed ? '云端同步未完成' : '本地修改尚未同步',
      message: failed
        ? `有 ${failed} 项同步失败。点「同步并关闭」会重试；取消则继续留在排课窗口。`
        : `还有 ${planPendingCount.value} 项修改只在本地。关闭前先同步到云端？`,
      okText: '同步并关闭',
      cancelText: '继续编辑',
      icon: failed ? 'x' : 'refresh',
    });
    if (!ok) return;
    const done = await drainPlanSync();
    if (!done) {
      notify.error('仍有修改未同步成功，请处理后再关闭');
      return;
    }
  }
  forceClosePlan();
  load();
}

function selectPasteDay(cell) {
  if (planEnded.value || cell.empty || cell.inTerm === false) return;
  pasteDate.value = cell.date;
}

function toggleSessionSelect(item, event) {
  if (planEnded.value) return;
  if (event?.detail === 2) return;
  const id = item.id;
  const set = new Set(selectedSessionIds.value);
  if (set.has(id)) set.delete(id);
  else set.add(id);
  selectedSessionIds.value = [...set];
  pasteDate.value = item.date;
}

function slotsFromSessions(rows) {
  const seen = new Set();
  const slots = [];
  for (const item of rows) {
    if (!item?.startTime) continue;
    const startTime = String(item.startTime).slice(0, 5);
    const endTime = item.endTime ? String(item.endTime).slice(0, 5) : '';
    const key = `${startTime}|${endTime}`;
    if (seen.has(key)) continue;
    seen.add(key);
    slots.push({ startTime, endTime });
  }
  return slots;
}

function copyPlanSlots() {
  if (planEnded.value || !plan.value) return;
  let rows = [];
  if (selectedSessionIds.value.length) {
    const idSet = new Set(selectedSessionIds.value);
    rows = (plan.value.sessions || []).filter((item) => idSet.has(item.id));
  } else if (pasteDate.value) {
    rows = (plan.value.sessions || []).filter(
      (item) => item.semesterId === planSemesterId.value && item.date === pasteDate.value && item.status === 'scheduled',
    );
  }
  const slots = slotsFromSessions(rows);
  if (!slots.length) {
    planError.value = '请先选中要复制的课次块';
    return;
  }
  planClipboard.value = slots;
  planError.value = `已复制 ${slots.length} 个时间：${slots.map((s) => (s.endTime ? `${s.startTime}-${s.endTime}` : s.startTime)).join('、')}`;
}

function pastePlanSlots() {
  if (!canPastePlan.value || !plan.value || !planSemesterId.value) return;
  const date = pasteDate.value;
  const semester = planSemester.value;
  if (semester && (date < semester.startDate || date > semester.endDate)) {
    planError.value = '目标日不在当前学期范围内';
    return;
  }
  let created = 0;
  let skipped = 0;
  const added = [];
  for (const slot of planClipboard.value) {
    if (hasSlotOnDate(date, slot.startTime)) {
      skipped += 1;
      continue;
    }
    const localId = nextTempId();
    const row = {
      id: localId,
      courseId: plan.value.course.id,
      semesterId: planSemesterId.value,
      date,
      startTime: slot.startTime,
      endTime: slot.endTime || null,
      weekday: weekdayOfDate(date),
      status: 'scheduled',
      kind: 'extra',
      _local: true,
    };
    added.push(row);
    enqueuePlanOp({
      type: 'create',
      localId,
      payload: {
        semesterId: planSemesterId.value,
        date,
        startTime: slot.startTime,
        endTime: slot.endTime || null,
      },
    });
    created += 1;
  }
  if (added.length) {
    plan.value = {
      ...plan.value,
      sessions: [...(plan.value.sessions || []), ...added],
    };
  }
  if (!created && skipped) {
    planError.value = `该日已有相同时间段（每个时间段一天只能一节），未粘贴`;
    notify.warn(planError.value);
    return;
  }
  const parts = [`已粘贴 ${created} 节到 ${date}`];
  if (skipped) parts.push(`跳过重复 ${skipped} 节`);
  planError.value = parts.join('，');
}

function deleteSelectedSessions() {
  if (planEnded.value || !plan.value || !selectedSessionIds.value.length) return;
  const ids = [...new Set(selectedSessionIds.value.map(resolveSessionId))];
  const idSet = new Set(ids);
  plan.value = {
    ...plan.value,
    sessions: (plan.value.sessions || []).filter((item) => !idSet.has(item.id)),
  };
  selectedSessionIds.value = [];
  planEditSeq += 1;
  for (const id of ids) {
    if (isLocalSession(id)) {
      const create = planSyncQueue.value.find((op) => op.type === 'create' && op.localId === id);
      if (create?.status === 'syncing') {
        // 创建请求已发出：等它回来后再删
        create.cancelled = true;
      } else {
        planSyncQueue.value = planSyncQueue.value.filter((op) => op !== create);
      }
      continue;
    }
    enqueuePlanOp({ type: 'delete', serverId: id }, false);
  }
  flushPlanSync();
  planError.value = `已删除 ${ids.length} 节（后台同步中）`;
}

function onPlanKeydown(event) {
  if (!plan.value || planEnded.value) return;
  const tag = String(event.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable) return;
  const key = String(event.key || '').toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  if (mod && key === 'c') {
    event.preventDefault();
    copyPlanSlots();
    return;
  }
  if (mod && key === 'v') {
    event.preventDefault();
    pastePlanSlots();
    return;
  }
  if (key === 'delete' || key === 'backspace') {
    if (!selectedSessionIds.value.length) return;
    event.preventDefault();
    deleteSelectedSessions();
    return;
  }
  if (key === 'escape') {
    selectedSessionIds.value = [];
    pasteDate.value = '';
  }
}

function onPlanWindowKey(event) {
  if (!plan.value || sessionForm.value || quickForm.value) return;
  onPlanKeydown(event);
}

function openQuick() {
  if (planEnded.value || !plan.value) return;
  const rows = (plan.value.sessions || []).filter((item) => item.semesterId === planSemesterId.value && item.status === 'scheduled');
  const seen = new Set();
  const slots = [];
  for (const item of rows) {
    if (!item.weekday || item.weekday >= 6 || !item.startTime) continue;
    const key = `${item.weekday}|${item.startTime}|${item.endTime || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    slots.push({ weekday: String(item.weekday), startTime: item.startTime, endTime: item.endTime || '' });
  }
  planError.value = '';
  quickForm.value = {
    count: rows.length || 16,
    slots: slots.length ? slots : [{ weekday: '1', startTime: '16:00', endTime: '17:00' }],
  };
}

async function runQuick() {
  if (!quickForm.value || !plan.value || !planSemesterId.value) return;
  if (planSyncQueue.value.length || planSyncRunning.value) {
    if (!(await drainPlanSync())) {
      planError.value = '请先等本地修改同步完成，再快捷生成';
      return;
    }
  }
  const slots = quickForm.value.slots.map((slot) => ({
    weekday: Number(slot.weekday),
    startTime: slot.startTime,
    endTime: slot.endTime || null,
  }));
  if (slots.some((slot) => !slot.startTime)) {
    planError.value = '请填写每节课的开始时间';
    return;
  }
  const count = Number(quickForm.value.count);
  if (!Number.isInteger(count) || count < 1 || count > 200) {
    planError.value = '生成次数请填 1 到 200';
    return;
  }
  planSaving.value = true;
  planError.value = '';
  try {
    const data = await api.generateCourse(plan.value.course.id, { semesterId: planSemesterId.value, slots, count });
    const short = data.created < count ? `，学期结束前只排到 ${data.created} 节` : '';
    quickForm.value = null;
    planError.value = `已生成 ${data.created} 节${short}`;
    await refreshPlan();
  } catch (err) {
    planError.value = err.message;
    notify.error(err.message || '生成失败');
  } finally {
    planSaving.value = false;
  }
}

function openSession(item) {
  if (planEnded.value) return;
  sessionError.value = '';
  sessionForm.value = {
    id: item.id,
    date: item.date,
    startTime: item.startTime || '',
    endTime: item.endTime || '',
  };
}

function openAdd(date) {
  if (planEnded.value) return;
  sessionError.value = '';
  sessionForm.value = { id: null, date, startTime: '16:00', endTime: '17:00' };
}

async function refreshPlan() {
  const kept = planSemester.value;
  const data = await api.coursePlan(plan.value.course.id);
  if (kept && !data.semesters.some((item) => item.id === kept.id)) data.semesters.unshift(kept);
  plan.value = data;
  if (!planSemesterId.value) planSemesterId.value = data.semesters[0]?.id || kept?.id || null;
  await load();
}

function saveSession() {
  if (!sessionForm.value || !plan.value) return;
  sessionError.value = '';
  const body = {
    date: sessionForm.value.date,
    startTime: sessionForm.value.startTime,
    endTime: sessionForm.value.endTime || null,
    semesterId: planSemesterId.value,
  };
  if (!body.startTime) {
    sessionError.value = '请填写开始时间';
    return;
  }
  if (sessionForm.value.id) {
    const id = resolveSessionId(sessionForm.value.id);
    if (!(plan.value.sessions || []).some((item) => item.id === id)) {
      sessionForm.value = null;
      planError.value = '这节课已被删除';
      return;
    }
    const conflict = (plan.value.sessions || []).some((item) => {
      if (item.id === id) return false;
      return item.semesterId === planSemesterId.value
        && item.date === body.date
        && String(item.startTime || '').slice(0, 5) === String(body.startTime).slice(0, 5)
        && item.status !== 'cancelled'
        && item.status !== 'rescheduled';
    });
    if (conflict) {
      sessionError.value = '这一天这个时间已经有课（每个时间段一天只能一节）';
      return;
    }
    plan.value = {
      ...plan.value,
      sessions: (plan.value.sessions || []).map((item) => (item.id === id
        ? {
          ...item,
          date: body.date,
          startTime: body.startTime,
          endTime: body.endTime,
          weekday: weekdayOfDate(body.date),
        }
        : item)),
    };
    if (isLocalSession(id)) {
      planEditSeq += 1;
      const create = planSyncQueue.value.find((op) => op.type === 'create' && op.localId === id);
      if (create) {
        // 发送中也直接改 payload，请求回来后会按最新值补一次更新
        create.payload = { ...create.payload, ...body };
        if (create.status === 'failed') create.status = 'pending';
      }
      flushPlanSync();
    } else {
      enqueuePlanOp({ type: 'update', serverId: id, payload: body });
    }
  } else {
    if (hasSlotOnDate(body.date, body.startTime)) {
      sessionError.value = '这一天这个时间已经有课（每个时间段一天只能一节）';
      return;
    }
    const localId = nextTempId();
    plan.value = {
      ...plan.value,
      sessions: [...(plan.value.sessions || []), {
        id: localId,
        courseId: plan.value.course.id,
        semesterId: planSemesterId.value,
        date: body.date,
        startTime: body.startTime,
        endTime: body.endTime,
        weekday: weekdayOfDate(body.date),
        status: 'scheduled',
        kind: 'extra',
        _local: true,
      }],
    };
    enqueuePlanOp({ type: 'create', localId, payload: body });
  }
  sessionForm.value = null;
  planError.value = '已保存到本地，正在同步云端';
}

function removeSession() {
  if (!sessionForm.value?.id || !plan.value) return;
  selectedSessionIds.value = [sessionForm.value.id];
  sessionForm.value = null;
  deleteSelectedSessions();
}

onMounted(async () => {
  document.addEventListener('mousedown', onTeacherPointer);
  window.addEventListener('resize', placeTeacherMenu);
  window.addEventListener('scroll', placeTeacherMenu, true);
  window.addEventListener('keydown', onPlanWindowKey);
  try {
    const jobs = [api.categories(), api.teachers(), api.schools(), api.semesters()];
    if (!schoolAccount) jobs.push(api.schoolAccounts());
    const settled = await Promise.allSettled(jobs);
    const valueOf = (i) => (settled[i].status === 'fulfilled' ? settled[i].value : []);
    categories.value = valueOf(0) || [];
    teachers.value = Array.isArray(valueOf(1)) ? valueOf(1) : [];
    schools.value = Array.isArray(valueOf(2)) ? valueOf(2).filter((item) => item.status !== 0) : [];
    semesters.value = Array.isArray(valueOf(3)) ? valueOf(3) : [];
    schoolAccounts.value = Array.isArray(valueOf(4)) ? valueOf(4) : [];
    const failed = settled.find((item) => item.status === 'rejected');
    if (failed) formError.value = failed.reason?.message || '部分基础数据加载失败，可刷新重试';
  } catch (err) {
    formError.value = err.message || '加载失败';
  }
  await load();
});
onActivated(() => {
  // keep-alive 切回：其它页弹窗改完课程/老师后，列表要跟上
  if (!planPageActivated) {
    planPageActivated = true;
    return;
  }
  if (ready.value && !plan.value) load();
});
function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, '0')}`;
}
function openTimetable() {
  timetableMonth.value = timetableMonth.value || currentMonthKey();
  timetableOpen.value = true;
  loadTimetable();
}
function shiftTimetable(delta) {
  const [year, month] = String(timetableMonth.value || currentMonthKey()).split('-').map(Number);
  const next = new Date(year, month - 1 + delta, 1);
  timetableMonth.value = `${next.getFullYear()}-${`${next.getMonth() + 1}`.padStart(2, '0')}`;
  loadTimetable();
}
const timetableDays = computed(() => {
  const month = timetableMonth.value;
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const [year, mon] = month.split('-').map(Number);
  const last = new Date(year, mon, 0);
  const cursor = new Date(year, mon - 1, 1);
  const lead = (cursor.getDay() || 7) - 1;
  cursor.setDate(cursor.getDate() - lead);
  const byDate = new Map();
  for (const item of visibleTimetableSessions.value) {
    const list = byDate.get(item.date) || [];
    list.push(item);
    byDate.set(item.date, list);
  }
  const days = [];
  while (cursor <= last || days.length % 7 !== 0) {
    const date = `${cursor.getFullYear()}-${`${cursor.getMonth() + 1}`.padStart(2, '0')}-${`${cursor.getDate()}`.padStart(2, '0')}`;
    const inMonth = date.startsWith(month);
    days.push({
      date,
      day: cursor.getDate(),
      inMonth,
      weekend: cursor.getDay() === 0 || cursor.getDay() === 6,
      items: inMonth ? (byDate.get(date) || []) : [],
    });
    cursor.setDate(cursor.getDate() + 1);
    if (days.length > 42) break;
  }
  return days;
});
const timetableCourses = computed(() => {
  const map = new Map();
  for (const item of timetableSessions.value) {
    const id = item.course?.id || item.courseId;
    if (!id || map.has(id)) continue;
    map.set(id, { id, title: item.course?.title || `课程#${id}`, school: item.course?.school || '' });
  }
  return [...map.values()].sort((a, b) => a.title.localeCompare(b.title, 'zh'));
});
const visibleTimetableSessions = computed(() => {
  if (timetablePickAll.value) return timetableSessions.value;
  const picked = new Set(timetablePicked.value);
  return timetableSessions.value.filter((item) => picked.has(item.course?.id || item.courseId));
});
const allTimetableCourses = computed(() => timetablePickAll.value || (
  timetableCourses.value.length > 0 && timetableCourses.value.every((course) => timetablePicked.value.includes(course.id))
));
function coursePicked(id) {
  return timetablePickAll.value || timetablePicked.value.includes(id);
}
function toggleAllTimetableCourses(event) {
  if (event.target.checked) {
    timetablePickAll.value = true;
    timetablePicked.value = [];
    return;
  }
  timetablePickAll.value = false;
  timetablePicked.value = [];
}
function toggleTimetableCourse(id) {
  const ids = timetableCourses.value.map((course) => course.id);
  const current = timetablePickAll.value ? [...ids] : [...timetablePicked.value];
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  if (!next.length) {
    timetablePickAll.value = false;
    timetablePicked.value = [];
    return;
  }
  if (next.length === ids.length) {
    timetablePickAll.value = true;
    timetablePicked.value = [];
    return;
  }
  timetablePickAll.value = false;
  timetablePicked.value = next;
}
function exportCourseIds() {
  if (timetablePickAll.value) return '';
  return timetablePicked.value.length ? timetablePicked.value.join(',') : '0';
}

async function loadTimetable() {
  if (!timetableMonth.value) return;
  timetableLoading.value = true;
  timetableError.value = '';
  try {
    const data = await api.sessions({ month: timetableMonth.value });
    timetableSessions.value = data?.list || [];
  } catch (err) {
    timetableSessions.value = [];
    timetableError.value = err.message || '课表加载失败';
  } finally {
    timetableLoading.value = false;
  }
}
async function exportTimetable() {
  if (!timetableMonth.value) return;
  timetableExporting.value = true;
  try {
    await api.exportTimetable(timetableMonth.value, exportCourseIds());
    notify.success('课表已导出');
  } catch (err) {
    notify.error(err.message || '导出失败');
  } finally {
    timetableExporting.value = false;
  }
}

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onTeacherPointer);
  window.removeEventListener('resize', placeTeacherMenu);
  window.removeEventListener('scroll', placeTeacherMenu, true);
  window.removeEventListener('keydown', onPlanWindowKey);
  stopPlanTimers();
});
</script>

<style scoped>
.tt-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.tt-courses { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.tt-course {
  display: inline-flex; align-items: center; gap: 6px; max-width: 100%;
  padding: 4px 8px; border: 1px solid #e4e7ec; border-radius: 999px; background: #fff; font-size: 12px; color: #344054;
}
.tt-course.on, .tt-course.all { border-color: #b2ccff; background: #eff4ff; }
.tt-course input { margin: 0; accent-color: var(--primary, #2563eb); }
.tt-course small { color: #98a2b3; }
.tt-bar input[type="month"] { height: 36px; border: 1px solid #e4e7ec; border-radius: 8px; padding: 0 10px; }
.tt-board { border: 1px solid #e4e7ec; border-radius: 12px; overflow: hidden; }
.tt-head, .tt-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.tt-head span { background: #1d4ed8; color: #fff; text-align: center; font-size: 12px; font-weight: 700; padding: 8px 0; }
.tt-head span:nth-child(6), .tt-head span:nth-child(7) { background: #334155; }
.tt-day { min-height: 108px; border-top: 1px solid #eaecf0; border-left: 1px solid #f2f4f7; padding: 6px; background: #fff; }
.tt-day:nth-child(7n + 1) { border-left: 0; }
.tt-day.weekend { background: #f8fafc; }
.tt-day.out { background: #f8fafc; color: #d0d5dd; }
.tt-day strong { display: block; font-size: 12px; color: #667085; margin-bottom: 4px; }
.tt-day.out strong { color: #d0d5dd; }
.tt-item { border-radius: 8px; padding: 4px 6px; margin-bottom: 4px; background: #eff4ff; color: #1e3a8a; }
.tt-item b, .tt-item span, .tt-item small { display: block; line-height: 1.35; }
.tt-item b { font-size: 11px; }
.tt-item span { font-size: 12px; font-weight: 700; }
.tt-item small { font-size: 11px; opacity: .85; }
.tt-item.completed { background: #ecfdf3; color: #067647; }
.tt-item.holiday { background: #fffaeb; color: #b54708; }
.tt-item.cancelled, .tt-item.rescheduled { background: #f2f4f7; color: #667085; }
.tt-item.observe { background: #f4f3ff; color: #5925dc; }
</style>
