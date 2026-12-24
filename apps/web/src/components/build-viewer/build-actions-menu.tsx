import type { BuildVisibility } from "@arsenyx/shared/api/build-dto"
import { DELETION_RETENTION_DAYS } from "@arsenyx/shared/api/limits"
import { useNavigate } from "@tanstack/react-router"
import {
  Bug,
  Code2,
  Eye,
  GitFork,
  Link2,
  MoreHorizontal,
  ShieldX,
  Trash2,
} from "lucide-react"
import { useState } from "react"

import { openReportDialog } from "@/components/report-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { authClient } from "@/lib/auth-client"
import { useGoSignIn } from "@/lib/auth-guards"
import {
  useAdminDeleteBuild,
  useAdminSetBuildVisibility,
} from "@/lib/queries/admin-actions"
import { useDeleteBuild, useForkBuild } from "@/lib/queries/build-query"
import { copyToClipboard } from "@/lib/util/clipboard"
import { formatVisibility } from "@/lib/util/user-display"

const VISIBILITIES: BuildVisibility[] = ["PUBLIC", "UNLISTED", "PRIVATE"]

/**
 * "More actions" overflow menu for the viewer header: Fork (anyone signed
 * in), Delete (behind a confirm dialog, for viewers the API marks
 * `canDelete`: a solo build's author, an org build's org admins). Admins
 * additionally get
 * an in-context moderation section — change visibility / delete — without a
 * trip to the admin panel.
 */
export function BuildActionsMenu({
  slug,
  name,
  canDelete,
  inOrg,
  visibility,
}: {
  slug: string
  name: string
  canDelete: boolean
  /** Published under an org, whose admins can restore it once deleted. */
  inOrg: boolean
  visibility: BuildVisibility
}) {
  const { data: session } = authClient.useSession()
  const isAdmin = session?.user?.isAdmin === true
  const navigate = useNavigate()
  const goSignIn = useGoSignIn()
  const fork = useForkBuild(slug)
  const del = useDeleteBuild(slug)
  const adminSetVisibility = useAdminSetBuildVisibility(slug)
  const adminDelete = useAdminDeleteBuild()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [adminConfirmOpen, setAdminConfirmOpen] = useState(false)

  const buildUrl = () => `${window.location.origin}/builds/${slug}`
  const onCopyLink = () => void copyToClipboard(buildUrl(), "Link copied")
  const onCopyEmbed = () =>
    void copyToClipboard(
      `<iframe src="${buildUrl()}?embed=1" style="width:100%;border:none" height="1" loading="lazy"></iframe>`,
      "Embed code copied",
    )

  const onFork = () => {
    if (!session?.user) {
      goSignIn()
      return
    }
    fork.mutate(undefined, {
      onSuccess: ({ slug: newSlug }) => {
        void navigate({ to: "/builds/$slug", params: { slug: newSlug } })
      },
    })
  }

  const onDelete = () => {
    del.mutate(undefined, {
      onSuccess: () => {
        setConfirmOpen(false)
        void navigate({ to: "/builds/mine" })
      },
    })
  }

  const onAdminDelete = () => {
    adminDelete.mutate(slug, {
      onSuccess: () => {
        setAdminConfirmOpen(false)
        // The build is gone — returning to the viewer would 404.
        void navigate({ to: "/" })
      },
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" aria-label="More actions" />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onClick={onCopyLink}>
            <Link2 />
            Copy link
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onCopyEmbed}>
            <Code2 />
            Copy embed code
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onFork} disabled={fork.isPending}>
            <GitFork />
            {fork.isPending ? "Forking…" : "Fork"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => openReportDialog()}>
            <Bug />
            Report a problem
          </DropdownMenuItem>
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setConfirmOpen(true)}
              >
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </>
          ) : null}
          {isAdmin ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Admin</DropdownMenuLabel>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Eye />
                    Visibility
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuRadioGroup
                      value={visibility}
                      onValueChange={(v) => {
                        if (v === visibility) return
                        adminSetVisibility.mutate(v as BuildVisibility)
                      }}
                    >
                      {VISIBILITIES.map((v) => (
                        <DropdownMenuRadioItem key={v} value={v}>
                          {formatVisibility(v)}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setAdminConfirmOpen(true)}
                >
                  <ShieldX />
                  Delete (admin)
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this build?</DialogTitle>
            <DialogDescription>
              {inOrg
                ? `This removes “${name}” from the organization. Its admins can restore it from the organization's settings for ${DELETION_RETENTION_DAYS} days.`
                : `This permanently removes “${name}”. This action cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={del.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={onDelete}
              disabled={del.isPending}
            >
              {del.isPending ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={adminConfirmOpen} onOpenChange={setAdminConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this build as admin?</DialogTitle>
            <DialogDescription>
              This permanently removes “{name}” from another user. This action
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setAdminConfirmOpen(false)}
              disabled={adminDelete.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={onAdminDelete}
              disabled={adminDelete.isPending}
            >
              {adminDelete.isPending ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
