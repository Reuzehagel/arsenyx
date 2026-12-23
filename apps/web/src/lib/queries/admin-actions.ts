import type {
  AdminBuildsResponse,
  AdminOrgsResponse,
  AdminStats,
  AdminUserFlag,
  AdminUsersResponse,
} from "@arsenyx/shared/api/admin"
import type { BuildVisibility } from "@arsenyx/shared/api/build-dto"
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import {
  apiCall,
  type ApiFetchInit,
  toQueryString,
} from "@/lib/util/api-client"

import { buildKeys, dropBuild } from "./build-keys"
import { dropOrg, invalidateOrg } from "./org-query"

type AdminListParams = { page: number; q: string }

const adminKeys = {
  users: ["admin", "users"] as const,
  builds: ["admin", "builds"] as const,
  orgs: ["admin", "orgs"] as const,
  stats: ["admin", "stats"] as const,
}

/** The admin panel shows the server's message verbatim. */
const adminCall = <T = unknown>(path: string, init: ApiFetchInit = {}) =>
  apiCall<T>(path, { ...init, serverMessage: true })

const listQuery = (p: AdminListParams) =>
  toQueryString({ page: p.page, q: p.q }, { page: 1 })

// ---------------- Users

export const adminUsersQuery = (params: { page: number; q: string }) =>
  queryOptions({
    queryKey: [...adminKeys.users, params],
    queryFn: () =>
      adminCall<AdminUsersResponse>(`/admin/users${listQuery(params)}`),
  })

export function useAdminPatchUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      id: string
      patch: Partial<Record<AdminUserFlag, boolean>>
    }) =>
      adminCall(`/admin/users/${encodeURIComponent(input.id)}`, {
        method: "PATCH",
        json: input.patch,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.users })
    },
  })
}

export function useAdminDeleteUser() {
  const qc = useQueryClient()
  return useMutation({
    meta: { errorToast: "Couldn't delete the user" },
    mutationFn: (id: string) =>
      adminCall<void>(`/admin/users/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.users })
      void qc.invalidateQueries({ queryKey: adminKeys.stats })
      void qc.invalidateQueries({ queryKey: buildKeys.lists })
    },
  })
}

// ---------------- Builds (admin view)

export const adminBuildsQuery = (params: AdminListParams) =>
  queryOptions({
    queryKey: [...adminKeys.builds, params],
    queryFn: () =>
      adminCall<AdminBuildsResponse>(`/admin/builds${listQuery(params)}`),
  })

export function useAdminDeleteBuild() {
  const qc = useQueryClient()
  return useMutation({
    meta: { errorToast: "Couldn't delete the build" },
    mutationFn: (slug: string) =>
      adminCall<void>(`/admin/builds/${encodeURIComponent(slug)}`, {
        method: "DELETE",
      }),
    onSuccess: (_data, slug) => {
      dropBuild(qc, slug)
      void qc.invalidateQueries({ queryKey: adminKeys.builds })
      void qc.invalidateQueries({ queryKey: adminKeys.stats })
    },
  })
}

export function useAdminSetBuildVisibility(slug: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (visibility: BuildVisibility) =>
      adminCall(`/admin/builds/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        json: { visibility },
      }),
    onSuccess: () => {
      // The viewer reads this build under buildKeys.detail; refresh it so the
      // header visibility badge tracks the change without a manual reload.
      void qc.invalidateQueries({ queryKey: buildKeys.detail(slug) })
      void qc.invalidateQueries({ queryKey: adminKeys.builds })
      void qc.invalidateQueries({ queryKey: buildKeys.lists })
    },
  })
}

// ---------------- Orgs

export const adminOrgsQuery = (params: { page: number; q: string }) =>
  queryOptions({
    queryKey: [...adminKeys.orgs, params],
    queryFn: () =>
      adminCall<AdminOrgsResponse>(`/admin/orgs${listQuery(params)}`),
  })

export function useAdminSetOrgVerified() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { slug: string; verified: boolean }) =>
      adminCall<{ id: string; slug: string; verified: boolean }>(
        `/admin/orgs/${encodeURIComponent(input.slug)}`,
        {
          method: "PATCH",
          json: { verified: input.verified },
        },
      ),
    // Flip the admin list optimistically: the PATCH + list refetch round trip
    // takes seconds on a cold Worker, and with no immediate feedback the
    // toggle reads as broken (and invites mis-clicks on other rows).
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: adminKeys.orgs })
      const snapshots = qc.getQueriesData<AdminOrgsResponse>({
        queryKey: adminKeys.orgs,
      })
      qc.setQueriesData<AdminOrgsResponse>(
        { queryKey: adminKeys.orgs },
        (old) =>
          old
            ? {
                ...old,
                orgs: old.orgs.map((o) =>
                  o.slug === input.slug
                    ? { ...o, verified: input.verified }
                    : o,
                ),
              }
            : old,
      )
      return { snapshots }
    },
    onError: (_err, _input, ctx) => {
      for (const [key, data] of ctx?.snapshots ?? []) {
        qc.setQueryData(key, data)
      }
    },
    // Confirm the admin list from the PATCH response rather than refetching:
    // the mutation response is authoritative, so a refetch would just spend a
    // round trip (and a flicker) to learn what we were already told.
    onSuccess: (data, input) => {
      qc.setQueriesData<AdminOrgsResponse>(
        { queryKey: adminKeys.orgs },
        (old) =>
          old
            ? {
                ...old,
                orgs: old.orgs.map((o) =>
                  o.slug === input.slug ? { ...o, verified: data.verified } : o,
                ),
              }
            : old,
      )
      invalidateOrg(qc, input.slug)
    },
  })
}

export function useAdminDeleteOrg() {
  const qc = useQueryClient()
  return useMutation({
    meta: { errorToast: "Couldn't delete the organization" },
    mutationFn: (slug: string) =>
      adminCall<void>(`/admin/orgs/${encodeURIComponent(slug)}`, {
        method: "DELETE",
      }),
    onSuccess: (_data, slug) => {
      dropOrg(qc, slug)
      void qc.invalidateQueries({ queryKey: adminKeys.orgs })
      void qc.invalidateQueries({ queryKey: adminKeys.stats })
    },
  })
}

// ---------------- Stats

export const adminStatsQuery = () =>
  queryOptions({
    queryKey: adminKeys.stats,
    queryFn: () => adminCall<AdminStats>(`/admin/stats`),
  })
