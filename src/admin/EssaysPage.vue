<script setup lang="ts">
import { useAdminI18n } from "@openrin/admin-runtime";
import { AdminListState, AdminPagination } from "@openrin/admin-ui";
import {
  RinBadge,
  RinButton,
  RinCard,
  RinColumn,
  RinDialog,
  RinInput,
  RinRow,
  RinSegmented,
  RinSelect,
  type RinSelectOption,
  RinTextarea,
} from "@openrin/ui";
import { Pencil, Plus, Trash2 } from "lucide-vue-next";
import { computed, onMounted, reactive, ref, watch } from "vue";
import {
  createAlbum,
  createEssay,
  createGroup,
  deleteAlbum,
  deleteEssay,
  deleteGroup,
  listAlbums,
  listEssays,
  listGroups,
  updateAlbum,
  updateEssay,
  updateGroup,
  type AdminAlbum,
  type AdminEssay,
  type AdminGroup,
  type EssayPayload,
} from "./api.ts";

const { t } = useAdminI18n();
const PAGE_SIZE = 20;

type Tab = "essays" | "groups" | "albums";
const tab = ref<Tab>("essays");

const loading = ref(false);
const hasLoaded = ref(false);
const error = ref("");

const essays = ref<AdminEssay[]>([]);
const total = ref(0);
const page = ref(1);
const keyword = ref("");
const filterGroup = ref("");
const filterAlbum = ref("");

const groups = ref<AdminGroup[]>([]);
const albums = ref<AdminAlbum[]>([]);

const tabOptions = computed(() => [
  { value: "essays", label: t("essaysAdmin.tabEssays") },
  { value: "groups", label: t("essaysAdmin.tabGroups") },
  { value: "albums", label: t("essaysAdmin.tabAlbums") },
]);

const groupFilterOptions = computed<RinSelectOption[]>(() => [
  { value: "", label: t("essaysAdmin.allGroups") },
  ...groups.value.map((g) => ({ value: String(g.id), label: `${g.name} (${g.count})` })),
]);

const albumFilterOptions = computed<RinSelectOption[]>(() => [
  { value: "", label: t("essaysAdmin.allAlbums") },
  ...albums.value.map((a) => ({ value: String(a.id), label: `${a.name} (${a.count})` })),
]);

const formGroupOptions = computed<RinSelectOption[]>(() => [
  { value: "", label: "—" },
  ...groups.value.map((g) => ({ value: String(g.id), label: g.name })),
]);

const formAlbumOptions = computed<RinSelectOption[]>(() => [
  { value: "", label: "—" },
  ...albums.value.map((a) => ({ value: String(a.id), label: a.name })),
]);

async function loadEssays() {
  loading.value = true;
  error.value = "";
  try {
    const res = await listEssays({
      q: keyword.value.trim(),
      groupId: filterGroup.value ? Number(filterGroup.value) : null,
      albumId: filterAlbum.value ? Number(filterAlbum.value) : null,
      limit: PAGE_SIZE,
      offset: (page.value - 1) * PAGE_SIZE,
    });
    essays.value = res.items;
    total.value = res.total;
    hasLoaded.value = true;
  } catch {
    error.value = t("essaysAdmin.loadFailed");
  } finally {
    loading.value = false;
  }
}

async function loadGroups() {
  try {
    const res = await listGroups();
    groups.value = res.items;
  } catch {
    error.value = t("essaysAdmin.loadFailed");
  }
}

async function loadAlbums() {
  try {
    const res = await listAlbums();
    albums.value = res.items;
  } catch {
    error.value = t("essaysAdmin.loadFailed");
  }
}

function reloadAll() {
  void Promise.all([loadEssays(), loadGroups(), loadAlbums()]);
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
watch([keyword, filterGroup, filterAlbum], () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    page.value = 1;
    void loadEssays();
  }, 280);
});

function changePage(next: number) {
  page.value = next;
  void loadEssays();
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ---------- Essay dialog ----------
const essayOpen = ref(false);
const essaySaving = ref(false);
const essayError = ref("");
const editingEssayId = ref<number | null>(null);
const essayForm = reactive({
  content: "",
  author: "",
  worksName: "",
  groupId: "",
  albumId: "",
  labels: "",
  likeTimes: "0",
  createdAt: "",
});

function openCreateEssay() {
  editingEssayId.value = null;
  essayError.value = "";
  Object.assign(essayForm, {
    content: "",
    author: "",
    worksName: "",
    groupId: filterGroup.value || "",
    albumId: filterAlbum.value || "",
    labels: "",
    likeTimes: "0",
    createdAt: "",
  });
  essayOpen.value = true;
}

function openEditEssay(item: AdminEssay) {
  editingEssayId.value = item.id;
  essayError.value = "";
  Object.assign(essayForm, {
    content: item.content,
    author: item.author,
    worksName: item.worksName,
    groupId: item.groupId ? String(item.groupId) : "",
    albumId: item.albumId ? String(item.albumId) : "",
    labels: (item.labels || []).join(", "),
    likeTimes: String(item.likeTimes ?? 0),
    createdAt: toLocalInput(item.createdAt),
  });
  essayOpen.value = true;
}

async function submitEssay() {
  const content = essayForm.content.trim();
  if (!content) {
    essayError.value = t("essaysAdmin.contentRequired");
    return;
  }
  essaySaving.value = true;
  essayError.value = "";
  const payload: EssayPayload = {
    content,
    author: essayForm.author.trim(),
    worksName: essayForm.worksName.trim(),
    groupId: essayForm.groupId ? Number(essayForm.groupId) : null,
    albumId: essayForm.albumId ? Number(essayForm.albumId) : null,
    labels: essayForm.labels
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean),
    likeTimes: Number(essayForm.likeTimes) || 0,
    createdAt: essayForm.createdAt ? new Date(essayForm.createdAt).toISOString() : null,
  };
  try {
    if (editingEssayId.value) await updateEssay(editingEssayId.value, payload);
    else await createEssay(payload);
    essayOpen.value = false;
    await Promise.all([loadEssays(), loadGroups(), loadAlbums()]);
  } catch {
    essayError.value = t("essaysAdmin.saveFailed");
  } finally {
    essaySaving.value = false;
  }
}

async function removeEssay(item: AdminEssay) {
  if (!window.confirm(t("essaysAdmin.deleteEssayConfirm"))) return;
  try {
    await deleteEssay(item.id);
    if (essays.value.length === 1 && page.value > 1) page.value -= 1;
    await Promise.all([loadEssays(), loadGroups(), loadAlbums()]);
  } catch {
    error.value = t("essaysAdmin.saveFailed");
  }
}

// ---------- Group dialog ----------
const groupOpen = ref(false);
const groupSaving = ref(false);
const groupError = ref("");
const editingGroupId = ref<number | null>(null);
const groupForm = reactive({ name: "", sortOrder: "0" });

function openCreateGroup() {
  editingGroupId.value = null;
  groupError.value = "";
  const maxSort = groups.value.reduce((m, g) => Math.max(m, g.sortOrder || 0), 0);
  groupForm.name = "";
  groupForm.sortOrder = String(maxSort + 10);
  groupOpen.value = true;
}

function openEditGroup(item: AdminGroup) {
  editingGroupId.value = item.id;
  groupError.value = "";
  groupForm.name = item.name;
  groupForm.sortOrder = String(item.sortOrder ?? 0);
  groupOpen.value = true;
}

async function submitGroup() {
  const name = groupForm.name.trim();
  if (!name) {
    groupError.value = t("essaysAdmin.groupNameRequired");
    return;
  }
  groupSaving.value = true;
  groupError.value = "";
  const payload = { name, sortOrder: Number(groupForm.sortOrder) || 0 };
  try {
    if (editingGroupId.value) await updateGroup(editingGroupId.value, payload);
    else await createGroup(payload);
    groupOpen.value = false;
    await Promise.all([loadGroups(), loadEssays(), loadAlbums()]);
  } catch {
    groupError.value = t("essaysAdmin.saveFailed");
  } finally {
    groupSaving.value = false;
  }
}

async function removeGroup(item: AdminGroup) {
  if (!window.confirm(t("essaysAdmin.deleteGroupConfirm"))) return;
  try {
    await deleteGroup(item.id);
    if (filterGroup.value === String(item.id)) filterGroup.value = "";
    await Promise.all([loadGroups(), loadEssays(), loadAlbums()]);
  } catch {
    error.value = t("essaysAdmin.saveFailed");
  }
}

// ---------- Album dialog ----------
const albumOpen = ref(false);
const albumSaving = ref(false);
const albumError = ref("");
const editingAlbumId = ref<number | null>(null);
const albumForm = reactive({ name: "", cover: "", brief: "" });

function openCreateAlbum() {
  editingAlbumId.value = null;
  albumError.value = "";
  albumForm.name = "";
  albumForm.cover = "";
  albumForm.brief = "";
  albumOpen.value = true;
}

function openEditAlbum(item: AdminAlbum) {
  editingAlbumId.value = item.id;
  albumError.value = "";
  albumForm.name = item.name;
  albumForm.cover = item.cover;
  albumForm.brief = item.brief;
  albumOpen.value = true;
}

async function submitAlbum() {
  const name = albumForm.name.trim();
  if (!name) {
    albumError.value = t("essaysAdmin.albumNameRequired");
    return;
  }
  albumSaving.value = true;
  albumError.value = "";
  const payload = { name, cover: albumForm.cover.trim(), brief: albumForm.brief.trim() };
  try {
    if (editingAlbumId.value) await updateAlbum(editingAlbumId.value, payload);
    else await createAlbum(payload);
    albumOpen.value = false;
    await Promise.all([loadAlbums(), loadEssays(), loadGroups()]);
  } catch {
    albumError.value = t("essaysAdmin.saveFailed");
  } finally {
    albumSaving.value = false;
  }
}

async function removeAlbum(item: AdminAlbum) {
  if (!window.confirm(t("essaysAdmin.deleteAlbumConfirm"))) return;
  try {
    await deleteAlbum(item.id);
    if (filterAlbum.value === String(item.id)) filterAlbum.value = "";
    await Promise.all([loadAlbums(), loadEssays(), loadGroups()]);
  } catch {
    error.value = t("essaysAdmin.saveFailed");
  }
}

function openCreateByTab() {
  if (tab.value === "essays") openCreateEssay();
  else if (tab.value === "groups") openCreateGroup();
  else openCreateAlbum();
}

onMounted(() => {
  reloadAll();
});
</script>

<template>
  <RinColumn :gap="4">
    <RinRow :gap="3" align="center" justify="between" wrap>
      <RinSegmented v-model="tab" :options="tabOptions" />
      <RinButton size="sm" @click="openCreateByTab">
        <Plus :size="14" />
        <span>
          {{
            tab === "essays"
              ? t("essaysAdmin.newEssay")
              : tab === "groups"
                ? t("essaysAdmin.newGroup")
                : t("essaysAdmin.newAlbum")
          }}
        </span>
      </RinButton>
    </RinRow>

    <p v-if="error" class="rin-text" data-size="xs" style="margin: 0; color: var(--rin-danger, #c0392b);">
      {{ error }}
    </p>

    <!-- Essays -->
    <template v-if="tab === 'essays'">
      <RinRow :gap="2" align="end" wrap>
        <RinInput
          id="essays-search"
          v-model="keyword"
          :placeholder="t('essaysAdmin.searchPlaceholder')"
          clearable
          style="flex: 1 1 14rem; min-width: 12rem;"
        />
        <RinSelect
          id="essays-filter-group"
          v-model="filterGroup"
          :options="groupFilterOptions"
          style="width: 11rem;"
        />
        <RinSelect
          id="essays-filter-album"
          v-model="filterAlbum"
          :options="albumFilterOptions"
          style="width: 11rem;"
        />
      </RinRow>

      <AdminListState
        :loading="loading"
        :has-loaded="hasLoaded"
        :empty="essays.length === 0"
        :loading-text="t('common.loading')"
        :empty-title="t('essaysAdmin.empty')"
      >
        <RinCard v-for="item in essays" :key="item.id" variant="elevated" padding="md">
          <RinColumn :gap="2">
            <p class="essay-admin-content">{{ item.content }}</p>
            <RinRow :gap="2" align="center" wrap class="rin-text" data-size="xs" data-tone="muted">
              <span v-if="item.author">{{ item.author }}</span>
              <span v-if="item.worksName">《{{ item.worksName }}》</span>
              <RinBadge v-if="item.groupName" variant="soft">{{ item.groupName }}</RinBadge>
              <RinBadge v-if="item.albumName" variant="soft" tone="info">{{ item.albumName }}</RinBadge>
              <span v-for="label in item.labels" :key="label" class="essay-admin-label"># {{ label }}</span>
            </RinRow>
            <RinRow :gap="3" align="center" justify="between" wrap class="rin-text" data-size="xs" data-tone="muted">
              <span>
                ♥ {{ item.likeTimes }} · {{ formatTime(item.createdAt) }}
              </span>
              <RinRow :gap="1" align="center">
                <RinButton size="sm" variant="ghost" @click="openEditEssay(item)">
                  <Pencil :size="14" />
                </RinButton>
                <RinButton size="sm" variant="ghost" @click="removeEssay(item)">
                  <Trash2 :size="14" />
                </RinButton>
              </RinRow>
            </RinRow>
          </RinColumn>
        </RinCard>
      </AdminListState>

      <AdminPagination
        :page="page"
        :page-size="PAGE_SIZE"
        :total="total"
        :loading="loading"
        @change="changePage"
      />
    </template>

    <!-- Groups -->
    <template v-else-if="tab === 'groups'">
      <AdminListState
        :loading="loading && !hasLoaded"
        :has-loaded="hasLoaded"
        :empty="groups.length === 0"
        :loading-text="t('common.loading')"
        :empty-title="t('essaysAdmin.emptyGroups')"
      >
        <RinCard v-for="item in groups" :key="item.id" variant="elevated" padding="md">
          <RinRow :gap="3" align="center" justify="between" wrap>
            <RinRow :gap="2" align="center" wrap>
              <span class="rin-text" data-weight="semibold">{{ item.name }}</span>
              <RinBadge variant="soft">{{ t("essaysAdmin.essayCount", { count: item.count }) }}</RinBadge>
              <span class="rin-text" data-size="xs" data-tone="muted">#{{ item.sortOrder }}</span>
            </RinRow>
            <RinRow :gap="1" align="center">
              <RinButton size="sm" variant="ghost" @click="openEditGroup(item)">
                <Pencil :size="14" />
              </RinButton>
              <RinButton size="sm" variant="ghost" @click="removeGroup(item)">
                <Trash2 :size="14" />
              </RinButton>
            </RinRow>
          </RinRow>
        </RinCard>
      </AdminListState>
    </template>

    <!-- Albums -->
    <template v-else>
      <AdminListState
        :loading="loading && !hasLoaded"
        :has-loaded="hasLoaded"
        :empty="albums.length === 0"
        :loading-text="t('common.loading')"
        :empty-title="t('essaysAdmin.emptyAlbums')"
      >
        <RinCard v-for="item in albums" :key="item.id" variant="elevated" padding="md">
          <RinRow :gap="3" align="start" justify="between" wrap>
            <RinRow :gap="3" align="start" style="flex: 1 1 18rem; min-width: 0;">
              <img v-if="item.cover" :src="item.cover" :alt="item.name" class="essay-admin-cover" loading="lazy" />
              <div v-else class="essay-admin-cover essay-admin-cover--empty">—</div>
              <RinColumn :gap="1" style="min-width: 0;">
                <RinRow :gap="2" align="center" wrap>
                  <span class="rin-text" data-weight="semibold">{{ item.name }}</span>
                  <RinBadge variant="soft">{{ t("essaysAdmin.essayCount", { count: item.count }) }}</RinBadge>
                </RinRow>
                <span v-if="item.brief" class="rin-text" data-size="xs" data-tone="muted">{{ item.brief }}</span>
              </RinColumn>
            </RinRow>
            <RinRow :gap="1" align="center">
              <RinButton size="sm" variant="ghost" @click="openEditAlbum(item)">
                <Pencil :size="14" />
              </RinButton>
              <RinButton size="sm" variant="ghost" @click="removeAlbum(item)">
                <Trash2 :size="14" />
              </RinButton>
            </RinRow>
          </RinRow>
        </RinCard>
      </AdminListState>
    </template>

    <!-- Essay dialog -->
    <RinDialog
      v-model:open="essayOpen"
      :title="editingEssayId ? t('essaysAdmin.editEssay') : t('essaysAdmin.newEssay')"
      size="md"
    >
      <form @submit.prevent="submitEssay">
        <RinColumn :gap="3">
          <RinTextarea
            id="essay-content"
            v-model="essayForm.content"
            :label="t('essaysAdmin.content')"
            :placeholder="t('essaysAdmin.contentPlaceholder')"
            :rows="5"
            required
          />
          <div class="essay-form-grid">
            <RinInput
              id="essay-author"
              v-model="essayForm.author"
              :label="t('essaysAdmin.author')"
              :placeholder="t('essaysAdmin.authorPlaceholder')"
            />
            <RinInput
              id="essay-works"
              v-model="essayForm.worksName"
              :label="t('essaysAdmin.worksName')"
              :placeholder="t('essaysAdmin.worksNamePlaceholder')"
            />
            <RinSelect
              id="essay-group"
              v-model="essayForm.groupId"
              :label="t('essaysAdmin.group')"
              :options="formGroupOptions"
            />
            <RinSelect
              id="essay-album"
              v-model="essayForm.albumId"
              :label="t('essaysAdmin.album')"
              :options="formAlbumOptions"
            />
            <RinInput
              id="essay-like-times"
              v-model="essayForm.likeTimes"
              type="number"
              :label="t('essaysAdmin.likeTimes')"
            />
            <RinInput
              id="essay-created"
              v-model="essayForm.createdAt"
              type="datetime-local"
              :label="t('essaysAdmin.createdAt')"
            />
          </div>
          <RinInput
            id="essay-labels"
            v-model="essayForm.labels"
            :label="t('essaysAdmin.labels')"
            :placeholder="t('essaysAdmin.labelsPlaceholder')"
          />
          <p v-if="essayError" class="rin-text" data-size="xs" style="margin: 0; color: var(--rin-danger, #c0392b);">
            {{ essayError }}
          </p>
          <RinRow :gap="2" justify="end">
            <RinButton type="button" variant="secondary" size="sm" :disabled="essaySaving" @click="essayOpen = false">
              {{ t("essaysAdmin.cancel") }}
            </RinButton>
            <RinButton type="submit" size="sm" :disabled="essaySaving || !essayForm.content.trim()">
              {{ t("essaysAdmin.save") }}
            </RinButton>
          </RinRow>
        </RinColumn>
      </form>
    </RinDialog>

    <!-- Group dialog -->
    <RinDialog
      v-model:open="groupOpen"
      :title="editingGroupId ? t('essaysAdmin.editGroup') : t('essaysAdmin.newGroup')"
      size="sm"
    >
      <form @submit.prevent="submitGroup">
        <RinColumn :gap="3">
          <RinInput
            id="group-name"
            v-model="groupForm.name"
            :label="t('essaysAdmin.name')"
            :placeholder="t('essaysAdmin.groupNamePlaceholder')"
            required
          />
          <RinInput
            id="group-sort"
            v-model="groupForm.sortOrder"
            type="number"
            :label="t('essaysAdmin.sortOrder')"
          />
          <p v-if="groupError" class="rin-text" data-size="xs" style="margin: 0; color: var(--rin-danger, #c0392b);">
            {{ groupError }}
          </p>
          <RinRow :gap="2" justify="end">
            <RinButton type="button" variant="secondary" size="sm" :disabled="groupSaving" @click="groupOpen = false">
              {{ t("essaysAdmin.cancel") }}
            </RinButton>
            <RinButton type="submit" size="sm" :disabled="groupSaving || !groupForm.name.trim()">
              {{ t("essaysAdmin.save") }}
            </RinButton>
          </RinRow>
        </RinColumn>
      </form>
    </RinDialog>

    <!-- Album dialog -->
    <RinDialog
      v-model:open="albumOpen"
      :title="editingAlbumId ? t('essaysAdmin.editAlbum') : t('essaysAdmin.newAlbum')"
      size="md"
    >
      <form @submit.prevent="submitAlbum">
        <RinColumn :gap="3">
          <RinInput
            id="album-name"
            v-model="albumForm.name"
            :label="t('essaysAdmin.name')"
            :placeholder="t('essaysAdmin.albumNamePlaceholder')"
            required
          />
          <RinInput
            id="album-cover"
            v-model="albumForm.cover"
            :label="t('essaysAdmin.cover')"
            :placeholder="t('essaysAdmin.coverPlaceholder')"
          />
          <RinTextarea
            id="album-brief"
            v-model="albumForm.brief"
            :label="t('essaysAdmin.brief')"
            :placeholder="t('essaysAdmin.briefPlaceholder')"
            :rows="3"
          />
          <p v-if="albumError" class="rin-text" data-size="xs" style="margin: 0; color: var(--rin-danger, #c0392b);">
            {{ albumError }}
          </p>
          <RinRow :gap="2" justify="end">
            <RinButton type="button" variant="secondary" size="sm" :disabled="albumSaving" @click="albumOpen = false">
              {{ t("essaysAdmin.cancel") }}
            </RinButton>
            <RinButton type="submit" size="sm" :disabled="albumSaving || !albumForm.name.trim()">
              {{ t("essaysAdmin.save") }}
            </RinButton>
          </RinRow>
        </RinColumn>
      </form>
    </RinDialog>
  </RinColumn>
</template>

<style scoped lang="less">
.essay-admin-content {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 14px;
  line-height: 1.7;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.essay-admin-label {
  opacity: 0.85;
}

.essay-admin-cover {
  width: 56px;
  height: 56px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
  background: var(--rin-surface-2, #f3f4f6);
}

.essay-admin-cover--empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--rin-text-muted, #9ca3af);
}

.essay-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 640px) {
  .essay-form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
