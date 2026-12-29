import { useQuery } from "@tanstack/react-query"
import {
  Link as RouterLink,
  useLocation,
  useNavigate,
} from "@tanstack/react-router"
import { LogIn } from "lucide-react"
import { useState } from "react"

import { Link } from "@/components/link"
import { openReportDialog } from "@/components/report-dialog"
import type { SettingsDialog as SettingsDialogType } from "@/components/settings-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { UserAvatar } from "@/components/user-avatar"
import { authClient } from "@/lib/auth-client"
import { showAppUpdateToast } from "@/lib/hooks/use-app-update"
import { myOrgsQuery } from "@/lib/queries/org-query"

export function UserMenu() {
  const { data: session, isPending } = authClient.useSession()
  const navigate = useNavigate()
  const { pathname, href } = useLocation()
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Not `lazy()`: a failed load there replaces the whole page with an error.
  const [SettingsDialog, setSettingsDialog] = useState<
    typeof SettingsDialogType | null
  >(null)
  const loadSettings = () =>
    import("@/components/settings-dialog").then((m) =>
      setSettingsDialog(() => m.SettingsDialog),
    )

  if (isPending) {
    return <Skeleton className="size-8 rounded-full" />
  }

  if (!session) {
    return (
      <Button
        size="sm"
        variant="ghost"
        render={
          <RouterLink
            to="/auth/signin"
            // On the sign-in pages, keep where they already return to.
            search={pathname.startsWith("/auth/") ? true : { redirect: href }}
          />
        }
        nativeButton={false}
        className="cursor-default"
      >
        <LogIn data-icon="inline-start" />
        Sign in
      </Button>
    )
  }

  const user = session.user
  const name = user.name ?? user.email ?? "Account"
  const isAdmin = user.isAdmin === true

  async function onSignOut() {
    await authClient.signOut()
    void navigate({ to: "/" })
  }

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          // A head start on the click, which retries and reports a failure.
          if (open) loadSettings().catch(() => {})
        }}
      >
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open user menu"
              className="relative"
            />
          }
        >
          <UserAvatar src={user.image} fallback={name} size={7} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <div className="flex flex-col gap-0.5 px-2 py-1.5">
            <span className="text-sm font-medium">{name}</span>
            {user.email ? (
              <span className="text-muted-foreground truncate text-xs">
                {user.email}
              </span>
            ) : null}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/profile" />}>
            My Profile
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/builds/mine" />}>
            My Builds
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/bookmarks" />}>
            My Bookmarks
          </DropdownMenuItem>
          <DropdownMenuItem
            // The file is gone when a deploy replaced it after this tab loaded.
            onClick={() =>
              loadSettings().then(
                () => setSettingsOpen(true),
                showAppUpdateToast,
              )
            }
          >
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openReportDialog()}>
            Report an issue
          </DropdownMenuItem>
          <UserMenuOrgs />
          {isAdmin ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/admin" />}>
                Admin
              </DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onSignOut}>Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {SettingsDialog ? (
        <SettingsDialog
          user={user}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
        />
      ) : null}
    </>
  )
}

function UserMenuOrgs() {
  const { data } = useQuery(myOrgsQuery())
  if (!data || data.memberships.length === 0) return null
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>My Organizations</DropdownMenuLabel>
        {data.memberships.map((m) => (
          <DropdownMenuItem
            key={m.organization.id}
            render={<Link href={`/org/${m.organization.slug}`} />}
          >
            <UserAvatar
              src={m.organization.image}
              fallback={m.organization.name}
              size={5}
              shape="rounded"
            />
            <span className="truncate">{m.organization.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </>
  )
}
