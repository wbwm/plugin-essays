import { apiRequest } from "@openrin/admin-runtime";

const BASE = "/api/v1/admin/essays";

export interface AdminEssay {
  id: number;
  content: string;
  author: string;
  worksName: string;
  groupId: number | null;
  groupName: string;
  albumId: number | null;
  albumName: string;
  labels: string[];
  likeTimes: number;
  createdAt: string;
}

export interface AdminGroup {
  id: number;
  name: string;
  sortOrder: number;
  count: number;
}

export interface AdminAlbum {
  id: number;
  name: string;
  cover: string;
  brief: string;
  createdAt: string;
  count: number;
}

export interface EssayPayload {
  content: string;
  author: string;
  worksName: string;
  groupId: number | null;
  albumId: number | null;
  labels: string[];
  likeTimes: number;
  createdAt: string | null;
}

export async function listEssays(params: {
  q?: string;
  groupId?: number | null;
  albumId?: number | null;
  limit?: number;
  offset?: number;
}): Promise<{ items: AdminEssay[]; total: number }> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.groupId) qs.set("groupId", String(params.groupId));
  if (params.albumId) qs.set("albumId", String(params.albumId));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.offset) qs.set("offset", String(params.offset));
  const str = qs.toString();
  return apiRequest<{ items: AdminEssay[]; total: number }>(str ? `${BASE}?${str}` : BASE);
}

export async function createEssay(payload: EssayPayload): Promise<{ ok: boolean; essay: AdminEssay }> {
  return apiRequest(BASE, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateEssay(id: number, payload: EssayPayload): Promise<{ ok: boolean; essay: AdminEssay }> {
  return apiRequest(`${BASE}/${id}`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function deleteEssay(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`${BASE}/${id}`, { method: "DELETE" });
}

export async function listGroups(): Promise<{ items: AdminGroup[] }> {
  return apiRequest(`${BASE}/groups`);
}

export async function createGroup(payload: { name: string; sortOrder: number }): Promise<{ ok: boolean; id: number }> {
  return apiRequest(`${BASE}/groups`, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateGroup(id: number, payload: { name: string; sortOrder: number }): Promise<{ ok: boolean }> {
  return apiRequest(`${BASE}/groups/${id}`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function deleteGroup(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`${BASE}/groups/${id}`, { method: "DELETE" });
}

export async function listAlbums(): Promise<{ items: AdminAlbum[] }> {
  return apiRequest(`${BASE}/albums`);
}

export async function createAlbum(payload: { name: string; cover: string; brief: string }): Promise<{ ok: boolean; id: number }> {
  return apiRequest(`${BASE}/albums`, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateAlbum(id: number, payload: { name: string; cover: string; brief: string }): Promise<{ ok: boolean }> {
  return apiRequest(`${BASE}/albums/${id}`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function deleteAlbum(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`${BASE}/albums/${id}`, { method: "DELETE" });
}
