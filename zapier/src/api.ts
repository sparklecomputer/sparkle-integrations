// Every call the app makes to Sparkle's public API, and the words a refusal is shown in.
import { randomUUID } from "node:crypto";
import type { HttpResponse, ZObject } from "zapier-platform-core";

const BASE_URL = "https://api.sparkle.ai/public/v1";

export interface NewDestination {
  name: string;
  url: string;
  moment_kinds: string[];
  min_confidence: number;
  include_imports: boolean;
}

export interface CustomMoment {
  name: string;
  label: string;
  status: "draft" | "live" | "disabled";
}

export interface Conversation {
  id: string;
  organization_id: string;
  title: string;
  metadata: Record<string, unknown>;
  environment: "test" | "live";
  origin: "api" | "playground" | "import" | "connection";
  moments_by_kind: Record<string, number>;
}

export interface Moment {
  id: string;
  kind: string;
  confidence: number;
  created_at: string;
}

interface Me {
  type: "api_key" | "personal_access_token";
}

interface Page<T> {
  items: T[];
  page_info: { has_next_page: boolean; end_cursor: string | null };
}

interface Refusal {
  code?: string;
  detail?: string;
  errors?: { message: string }[];
}

export async function getMe(z: ZObject): Promise<Me> {
  return (await request<Me>(z, "GET", "/me")).data;
}

/** The one organization the API key belongs to. */
export async function getOrganizationName(z: ZObject): Promise<string | undefined> {
  const { data } = await request<Page<{ name: string }>>(z, "GET", "/organizations");
  return data.items[0]?.name;
}

export async function listCustomMoments(z: ZObject): Promise<CustomMoment[]> {
  const moments: CustomMoment[] = [];
  let cursor: string | null = null;
  do {
    const params: Record<string, string> = { limit: "100", ...(cursor && { cursor }) };
    const { data }: HttpResponse<Page<CustomMoment>> = await request(z, "GET", "/moments", {
      params,
    });
    moments.push(...data.items);
    cursor = data.page_info.has_next_page ? data.page_info.end_cursor : null;
  } while (cursor);
  return moments;
}

/** The latest conversations, newest first. */
export async function listConversations(z: ZObject): Promise<Conversation[]> {
  const params = { limit: "100" };
  return (await request<Page<Conversation>>(z, "GET", "/conversations", { params })).data.items;
}

/** A conversation's first 100 moments, oldest first. */
export async function listMoments(z: ZObject, conversationId: string): Promise<Moment[]> {
  const path = `/conversations/${conversationId}/moments`;
  return (await request<Page<Moment>>(z, "GET", path, { params: { limit: "100" } })).data.items;
}

export async function createDestination(
  z: ZObject,
  destination: NewDestination
): Promise<{ id: string }> {
  const body = { preset: "zapier", ...destination };
  return (await request<{ id: string }>(z, "POST", "/destinations", { body })).data;
}

/** A destination that is already gone counts as deleted. */
export async function deleteDestination(z: ZObject, id: string): Promise<void> {
  await request(z, "DELETE", `/destinations/${id}`, { allowMissing: true });
}

// The API key is added to every request by the middleware in index.ts.
async function request<T>(
  z: ZObject,
  method: "GET" | "POST" | "DELETE",
  path: string,
  options: { params?: Record<string, string>; body?: object; allowMissing?: boolean } = {}
): Promise<HttpResponse<T>> {
  const { allowMissing, ...rest } = options;
  const response = await z.request<T>({
    url: `${BASE_URL}${path}`,
    method,
    headers: method === "POST" ? { "Idempotency-Key": randomUUID() } : {},
    skipThrowForStatus: true,
    ...rest,
  });
  const { status } = response;
  if (status < 400 || (status === 404 && allowMissing)) return response;

  const refusal = (response.data ?? {}) as Refusal;
  throw new z.errors.Error(explain(status, refusal), refusal.code, status);
}

function explain(status: number, refusal: Refusal): string {
  if (refusal.code === "limit.webhook_endpoints") {
    return `${refusal.detail} Each Zap that is on uses one. Delete one in Sparkle or upgrade your plan, then turn this Zap on again.`;
  }
  if (status === 401) {
    return "Sparkle did not accept this API key. It may have been revoked or expired: create a new one in Sparkle under Settings > API keys, then reconnect Sparkle here.";
  }
  if (refusal.code === "forbidden.insufficient_permissions") {
    return "This Sparkle API key is not allowed to do this. Use a key with the editor or owner role that isn't limited to certain permissions.";
  }
  if (status === 429 || status >= 500) {
    return "Sparkle could not answer right now. Wait a minute, then try again.";
  }
  const reasons = refusal.errors?.map((error) => error.message).join(". ");
  return `Sparkle did not accept this: ${reasons || refusal.detail || `status ${status}`}`;
}
