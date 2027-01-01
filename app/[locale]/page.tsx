import { getTranslations, setRequestLocale } from "next-intl/server";
import dayjs from "@/app/dayjs";
import { visibleProjects } from "@/lib/project-store";
import { projectCopy, type Project } from "@/lib/projects";
import { ProjectIcon } from "@/components/ProjectIcon";
import TablerArrowRight from "@/components/Icons/TablerArrowRight";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import { getPublishedPosts } from "@/app/actions/posts";
import { resolveHomeBioMarkdown } from "@/lib/bio";
import { getStoredHomeBio } from "@/lib/bio-store";
import { estimateReadingTime } from "@/lib/estimateReadingTime";
import { renderPostMarkdown } from "@/lib/md2html";
import { routeEnterProps } from "@/lib/routeParallax";
import { Link } from "@/navigation";
import styles from "./Home.module.scss";
import Main, { type RecentPost } from "./Main";

export const revalidate = 900;

function extractHost(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

function renderPortfolio(
  projects: Project[],
  locale: string,
  worksLabel: string,
  viewAllLabel: string,
  startStep: number,
) {
  if (!projects.length) return null;
  return (
    <section aria-labelledby="projects-heading" className={styles.section}>
      <div {...routeEnterProps("meta", startStep)} className={styles.sectionHeader}>
        <h2 id="projects-heading" className={styles.sectionTitle}>
          {worksLabel}
        </h2>
        <Link href="/projects" className={styles.sectionAction}>
          <span>{viewAllLabel}</span>
          <TablerArrowRight aria-hidden="true" className={styles.actionArrow} />
        </Link>
      </div>
      <ul className={styles.projects}>
        {projects.map((project, index) => {
          const { name, desc } = projectCopy(project, locale);
          const host = extractHost(project.href);
          return (
            <li key={project.id} {...routeEnterProps("item", startStep + 1 + index)}>
              <a
                href={project.href}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.projectRow}
              >
                <span className={styles.projectLead}>
                  <span className={styles.logo}>
                    <ProjectIcon icon={project.icon} thumbhash={project.thumbhash} />
                  </span>
                  <span className={styles.projectText}>
                    <span className={styles.projectName}>{name}</span>
                    <span className={styles.projectDesc}>{desc}</span>
                  </span>
                </span>
                <span className={styles.projectHost}>
                  <span className={styles.projectDomain}>{host}</span>
                  <TablerArrowUpRight aria-hidden="true" className={styles.projectArrow} />
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [allPosts, projects, storedBio, t, tGallery] = await Promise.all([
    getPublishedPosts(),
    visibleProjects(),
    getStoredHomeBio(),
    getTranslations({ locale, namespace: "home" }),
    getTranslations({ locale, namespace: "gallery" }),
  ]);

  const bioMarkdown = resolveHomeBioMarkdown(storedBio, locale);
  const { html: bioHtml } = await renderPostMarkdown(bioMarkdown);

  const recentPosts: RecentPost[] = allPosts
    .slice(0, 5)
    .map(({ title, slug, date, content, tags }) => ({
      title,
      slug,
      date,
      tags: (tags ?? []).slice(0, 2),
      minutes: Math.max(1, estimateReadingTime(content)),
    }));

  const portfolioStartStep = 4 + Math.max(recentPosts.length, 1);
  const portfolio = renderPortfolio(
    projects,
    locale,
    t("works"),
    tGallery("viewAll"),
    portfolioStartStep,
  );
  const currentYear = dayjs().tz().year();

  return (
    <Main bioHtml={bioHtml} posts={recentPosts} portfolio={portfolio} currentYear={currentYear} />
  );
}
