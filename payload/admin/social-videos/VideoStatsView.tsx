import { DefaultTemplate } from "@payloadcms/next/templates";
import { notFound, redirect } from "next/navigation";
import type { AdminViewServerProps, ServerProps } from "payload";
import { initialDashboard } from "../../../lib/social-video/catalog";
import { userRole } from "../../access/editorial";
import { VideoStatsDashboard } from "./VideoStatsDashboard";
import styles from "./videoStats.module.css";

export function VideoStatsView(props: AdminViewServerProps) {
  const { initPageResult, searchParams } = props;
  const { req, permissions, visibleEntities } = initPageResult;
  const { user } = req;
  const locale = searchParams?.language === "ar" ? "ar" : "en";
  if (!user) {
    const returnTo =
      locale === "ar" ? "/admin/video-stats?language=ar" : "/admin/video-stats";
    redirect(`/admin/login?${new URLSearchParams({ redirect: returnTo })}`);
  }
  if (userRole(user) !== "owner") notFound();

  return (
    <DefaultTemplate
      {...props}
      req={req}
      user={user}
      permissions={permissions}
      visibleEntities={visibleEntities}
    >
      <VideoStatsDashboard initial={initialDashboard()} locale={locale} />
    </DefaultTemplate>
  );
}

export function VideoStatsNavLink({ user }: ServerProps) {
  if (userRole(user) !== "owner") return null;
  return (
    <a className={styles.navLink} href="/admin/video-stats">
      Video stats
    </a>
  );
}
