import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { LogIn } from "lucide-react"
import { lazy, Suspense, useState } from "react"

import { Link } from "@/components/link"
import { openReportDialog } from "@/components/report-dialog"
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
import { myOrgsQuery } from "@/lib/queries/org-query"

const loadSettingsDialog = () => import("@/components/settings-dialog")
const SettingsDialog = lazy(() =>
  loadSettingsDialog().then((m) => ({ default: m.SettingsDialog })),
)

export function UserMenu() {
  const { data: session, isPending } = authClient.useSession()
  const navigate = useNavigate()
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Stays true after the first open, so closing still animates.
  const [settingsLoaded, setSettingsLoaded] = useState(false)

  if (isPending) {
    return <Skeleton className="size-8 rounded-full" />
  }

  if (!session) {
    return (
      <Button
        size="sm"
        variant="ghost"
        render={<Link href="/auth/signin" />}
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
          if (!open) return
          // Mounted (closed) before the click, or React holds back the lazy
          // dialog's first render for 300 ms. A failed load waits for the click.
          loadSettingsDialog().then(
            () => setSettingsLoaded(true),
            () => {},
          )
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
            onClick={() => {
              setSettingsLoaded(true)
              setSettingsOpen(true)
            }}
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
      {settingsLoaded ? (
        <Suspense fallback={null}>
          <SettingsDialog
            user={user}
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
          />
        </Suspense>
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
