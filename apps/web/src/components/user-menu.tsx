import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { LogIn } from "lucide-react"
import { useState } from "react"

import { Link } from "@/components/link"
import { openReportDialog } from "@/components/report-dialog"
import { SettingsDialog } from "@/components/settings-dialog"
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
import { proxyImage } from "@/lib/util/image-proxy"

export function UserMenu() {
  const { data: session, isPending } = authClient.useSession()
  const navigate = useNavigate()
  const [settingsOpen, setSettingsOpen] = useState(false)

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
  const initial = name.charAt(0).toUpperCase()
  const isAdmin = user.isAdmin === true

  async function onSignOut() {
    await authClient.signOut()
    void navigate({ to: "/" })
  }

  return (
    <>
      <DropdownMenu>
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
          {user.image ? (
            <img
              src={proxyImage(user.image) ?? ""}
              alt=""
              className="size-7 rounded-full object-cover"
            />
          ) : (
            <span className="bg-muted text-foreground flex size-7 items-center justify-center rounded-full text-sm font-medium">
              {initial}
            </span>
          )}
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
          <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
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
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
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
