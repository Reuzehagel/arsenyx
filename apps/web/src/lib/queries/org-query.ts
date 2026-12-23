import type { BuildListResponse } from "@arsenyx/shared/api/build-dto"
import type { OrgRole } from "@arsenyx/shared/api/common"
import { MAX_ORGS_PER_USER } from "@arsenyx/shared/api/limits"
import type {
  MyOrgsResponse,
  OrgBuildDeletion,
  OrgDeletedBuildsResponse,
  OrgDirectoryResponse,
  OrgProfile,
  OrgWriteRequest,
} from "@arsenyx/shared/api/orgs"
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import {
  apiCall,
  apiCallError,
  apiErrorInfo,
  apiFetch,
  type ApiFetchInit,
} from "@/lib/util/api-client"
import { directoryQueryString } from "@/lib/util/directory-search"

import { buildKeys, type BuildListParams } from "./build-keys"
import { listQueryString } from "./builds-list-query"

/** Org slugs are case-insensitive, so keys lowercase them: every caller hits
 *  one cache entry whatever casing the URL used. */
export const orgKeys = {
  all: ["orgs"] as const,
  directory: (page: number, q?: string) =>
    ["orgs", "directory", page, q ?? ""] as const,
  mine: ["orgs", "mine"] as const,
  detail: (slug: string) => ["org", slug.toLowerCase()] as const,
  deleted: (slug: string) => ["org", slug.toLowerCase(), "deleted"] as const,
}

/** After an org's name, slug, logo or badge changes: its page, the directory,
 *  the viewer's memberships, and every build card that credits it. */
export function invalidateOrg(qc: QueryClient, slug: string) {
  void qc.invalidateQueries({ queryKey: orgKeys.detail(slug) })
  void qc.invalidateQueries({ queryKey: orgKeys.all })
  void qc.invalidateQueries({ queryKey: buildKeys.lists })
}

/** After an org is deleted. */
export function dropOrg(qc: QueryClient, slug: string) {
  qc.removeQueries({ queryKey: orgKeys.detail(slug) })
  invalidateOrg(qc, slug)
}

const orgPath = (slug: string) => `/orgs/${encodeURIComponent(slug)}`

export const orgsDirectoryQuery = (page: number, q?: string) =>
  queryOptions({
    queryKey: orgKeys.directory(page, q),
    queryFn: () =>
      apiCall<OrgDirectoryResponse>(
        `/orgs/public${directoryQueryString(page, q)}`,
        { codes: { default: "failed to load organizations" } },
      ),
  })

export const orgQuery = (slug: string) =>
  queryOptions({
    queryKey: orgKeys.detail(slug),
    queryFn: () =>
      apiCall<OrgProfile>(orgPath(slug), {
        notFoundOn404: true,
        codes: { default: "failed to load organization" },
      }),
  })

export const orgBuildsQuery = (slug: string, params: BuildListParams) =>
  queryOptions({
    queryKey: buildKeys.orgList(slug, params),
    queryFn: () =>
      apiCall<BuildListResponse>(
        `${orgPath(slug)}/builds${listQueryString(params, "org")}`,
        { codes: { default: "failed to load builds" } },
      ),
  })

/** The org's recently deleted builds (admins only; the settings page). */
export const orgDeletedBuildsQuery = (slug: string) =>
  queryOptions({
    queryKey: orgKeys.deleted(slug),
    queryFn: () =>
      apiCall<OrgDeletedBuildsResponse>(`${orgPath(slug)}/deleted-builds`, {
        codes: { default: "failed to load deleted builds" },
      }),
  })

export const myOrgsQuery = () =>
  queryOptions({
    queryKey: orgKeys.mine,
    queryFn: () =>
      apiCall<MyOrgsResponse>(`/orgs`, {
        codes: { 401: "unauthorized", default: "failed to load organizations" },
      }),
    retry: false,
    // Memberships rarely change and org mutations invalidate orgKeys.mine,
    // so reopening the user menu shouldn't refetch every 30s.
    staleTime: 5 * 60_000,
  })

// ---------------- Mutations: the forms show the error's message.

const ORG_ERROR_MESSAGES: Record<string, string> = {
  org_limit: `You already run ${MAX_ORGS_PER_USER} organizations, which is the most one account can own.`,
  slug_taken: "That slug is already taken.",
  invalid_slug: "Slugs can only contain lowercase letters, digits, and dashes.",
  invalid_name: "Enter a name for the organization.",
  invalid_image_url: "The avatar must be a public https:// address.",
  invalid_username: "Enter a username.",
  user_not_found: "No user has that username.",
  already_member: "That user is already a member.",
  not_member: "That user is no longer a member.",
  last_admin: "An organization needs at least one admin.",
  forbidden: "Only the organization's admins can do that.",
  rate_limited: "Too many changes at once. Try again in a minute.",
}

/** The API's error code behind a failed org mutation. */
export const orgErrorCode = (error: Error | null) =>
  apiErrorInfo(error?.cause).code

async function orgCall<T = void>(path: string, init: ApiFetchInit): Promise<T> {
  try {
    return await apiFetch<T>(path, init)
  } catch (err) {
    const message = ORG_ERROR_MESSAGES[apiErrorInfo(err).code ?? ""]
    throw message
      ? new Error(message, { cause: err })
      : apiCallError(err, {
          serverMessage: true,
          codes: { default: "http_unknown" },
        })
  }
}

type OrgWriteResponse = { id: string; slug: string }

export function useCreateOrg() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: OrgWriteRequest) =>
      orgCall<OrgWriteResponse>(`/orgs`, { method: "POST", json: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgKeys.all })
    },
  })
}

export function useUpdateOrg(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Partial<OrgWriteRequest>) =>
      orgCall<OrgWriteResponse>(orgPath(slug), {
        method: "PATCH",
        json: input,
      }),
    onSuccess: (data) => {
      invalidateOrg(qc, slug)
      if (data.slug.toLowerCase() !== slug.toLowerCase()) {
        void qc.invalidateQueries({ queryKey: orgKeys.detail(data.slug) })
      }
    },
  })
}

/** Org settings → Build deletion (`PATCH /orgs/:slug`, admins only). */
export function useUpdateOrgBuildDeletion(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: OrgBuildDeletion) =>
      orgCall<OrgWriteResponse>(orgPath(slug), {
        method: "PATCH",
        json: input,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgKeys.detail(slug) })
    },
  })
}

export function useDeleteOrg(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => orgCall(orgPath(slug), { method: "DELETE" }),
    onSuccess: () => {
      dropOrg(qc, slug)
    },
  })
}

export function useAddOrgMember(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (username: string) =>
      orgCall(`${orgPath(slug)}/members`, {
        method: "POST",
        json: { username },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgKeys.detail(slug) })
    },
  })
}

const memberPath = (slug: string, userId: string) =>
  `${orgPath(slug)}/members/${encodeURIComponent(userId)}`

export function useUpdateOrgMemberRole(slug: string) {
  const qc = useQueryClient()
  const key = orgKeys.detail(slug)
  return useMutation({
    mutationFn: (input: { userId: string; role: OrgRole }) =>
      orgCall(memberPath(slug, input.userId), {
        method: "PATCH",
        json: { role: input.role },
      }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<OrgProfile>(key)
      if (prev) {
        qc.setQueryData<OrgProfile>(key, {
          ...prev,
          members: prev.members.map((m) =>
            m.user.id === input.userId ? { ...m, role: input.role } : m,
          ),
        })
      }
      return { prev }
    },
    onError: (_err, _input, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev)
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key })
    },
  })
}

export function useRemoveOrgMember(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) =>
      orgCall(memberPath(slug, userId), { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgKeys.detail(slug) })
      void qc.invalidateQueries({ queryKey: orgKeys.mine })
    },
  })
}

export function useRestoreOrgBuild(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (deletionId: string) =>
      apiCall<{ slug: string }>(
        `${orgPath(slug)}/deleted-builds/${encodeURIComponent(deletionId)}/restore`,
        {
          method: "POST",
          codes: {
            404: "That build can no longer be restored.",
            409: "That build is already back.",
            default: "Couldn't restore the build. Try again.",
          },
        },
      ),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: orgKeys.deleted(slug) })
      void qc.invalidateQueries({ queryKey: orgKeys.detail(slug) })
      void qc.invalidateQueries({ queryKey: buildKeys.lists })
    },
  })
}
