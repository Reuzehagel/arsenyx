import { MAX_ORGS_PER_USER } from "@arsenyx/shared/api/limits"
import { createFileRoute } from "@tanstack/react-router"

import { Link } from "@/components/link"
import { pageSeo } from "@/lib/seo"
import { EXTERNAL_LINKS, SITE_CONFIG } from "@/lib/util/constants"

export const Route = createFileRoute("/_app/terms")({
  head: () => pageSeo("/terms"),
  component: TermsPage,
})

const LAST_UPDATED = "2026-11-15"

function TermsPage() {
  return (
    <div className="wrap max-w-3xl flex-1 py-12">
      <div className="flex flex-col gap-6">
        <h1 className="text-4xl font-bold tracking-tight">Terms</h1>
        <p className="text-muted-foreground">Last updated: {LAST_UPDATED}</p>

        <article className="prose prose-neutral dark:prose-invert max-w-none">
          <p>
            {SITE_CONFIG.name} is a free, open-source Warframe build planner run
            by one person in the Netherlands. By using the site, you agree to
            the following — if you don&apos;t, please don&apos;t use it.
          </p>

          <h2>Use of the service</h2>
          <p>
            Browse all you want without an account. Signing in (via GitHub) lets
            you create builds, vote, bookmark, and join organizations.
            Don&apos;t use the service to do anything illegal, to post content
            that infringes other people&apos;s rights or is
            harassing/hateful/sexually explicit, or to abuse the API beyond the
            rate limits documented at{" "}
            <Link href="/docs/api#rate-limits">/docs/api#rate-limits</Link>. We
            may remove content or suspend accounts that break those rules, and
            we may also remove builds or other content at our discretion — for
            example spam, test, duplicate, or broken builds — to keep the site
            useful.
          </p>

          <h2>Content rules</h2>
          <p>
            Names and titles are for naming things, not for advertising.
            Don&apos;t put channel plugs, Discord invites, &ldquo;subscribe
            to&rdquo; lines, or other self-promotion in build titles,
            organization names, slugs, descriptions, or profile fields. Linking
            a video or article that walks through the build from inside its
            guide is fine &mdash; that&apos;s what guides are for. The test is
            whether the text is there to describe the build or to drive traffic
            somewhere else.
          </p>
          <p>
            Each account can own up to {MAX_ORGS_PER_USER} organizations. They
            are meant for clans, content creators, and communities with a shared
            set of builds; spinning up throwaway orgs to fill the directory is
            not a use we support, and we&apos;ll remove them.
          </p>

          <h2>Your content</h2>
          <p>
            Builds and guides you create are yours. When you publish a build
            publicly, you give {SITE_CONFIG.name} permission to host and display
            it, and you allow other users to view and fork it. That permission
            ends when you make the build private or delete it (apart from
            short-lived copies in database backups, which age out within 30
            days).
          </p>
          <p>
            A build you publish under an organization is the organization&apos;s
            to keep. Its members can edit it, but only its admins can delete it,
            move it out or roll back its edits (unless the organization lets
            members delete their own builds), and it stays up if you leave the
            organization or delete your account (passed to one of its admins,
            with your name taken off it). For a while after you publish a build
            to an organization (an hour, unless its admins set another length)
            you can still delete it or take it back yourself, in case you picked
            the wrong one.
          </p>

          <h2>Warframe</h2>
          <p>
            {SITE_CONFIG.name} is not affiliated with Digital Extremes Ltd.{" "}
            <i>Warframe</i> and everything in it — names, marks, art, game data
            — belongs to Digital Extremes or its licensors. Game data comes from
            Digital Extremes&apos; public exports and the Warframe community
            wiki, and is used consistent with the{" "}
            <Link
              href="https://www.warframe.com/eula"
              target="_blank"
              rel="noopener noreferrer"
            >
              Warframe EULA
            </Link>
            .
          </p>

          <h2>Open source</h2>
          <p>
            The source code is on{" "}
            <Link
              href={EXTERNAL_LINKS.github}
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </Link>{" "}
            under the MIT licence. That covers the code only — not user content
            and not Warframe assets.
          </p>

          <h2>No warranties</h2>
          <p>
            The service is provided as-is. It might break, lose data, or
            disappear; we&apos;ll do our best to avoid that, but we can&apos;t
            promise it. Nothing here limits rights you have under mandatory
            consumer-protection law in your country of residence within the
            EU/EEA.
          </p>

          <h2>Ending things</h2>
          <p>
            You can delete your account from settings at any time — see the{" "}
            <Link href="/privacy">Privacy</Link> page for what that does. If the
            service is ever shut down, we&apos;ll give at least 30 days&apos;
            notice on the site so you can export your builds first.
          </p>

          <h2>Governing law</h2>
          <p>
            Dutch law applies, without prejudice to mandatory consumer rules in
            your own EU/EEA country.
          </p>

          <h2>Changes</h2>
          <p>
            If these terms change, the &ldquo;Last updated&rdquo; date above
            will move. The full history is visible in the public repo.
          </p>
        </article>
      </div>
    </div>
  )
}
