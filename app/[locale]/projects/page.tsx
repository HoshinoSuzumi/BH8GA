import { getTranslations, setRequestLocale } from "next-intl/server";
import { Footer } from "@/components/Footer";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerBrandGithub from "@/components/Icons/TablerBrandGithub";
import { ProjectIcon } from "@/components/ProjectIcon";
import { visibleProjects } from "@/lib/project-store";
import { projectCopy } from "@/lib/projects";
import { routeEnterProps } from "@/lib/routeParallax";
import styles from "./Projects.module.scss";

export const revalidate = 900;

type Props = { params: Promise<{ locale: string }> };

function extractHost(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("projects");
  return { title: t("title"), description: t("subtitle") };
}

export default async function ProjectsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [projects, t] = await Promise.all([
    visibleProjects(),
    getTranslations({ locale, namespace: "projects" }),
  ]);

  return (
    <main className="mx-auto min-h-screen max-w-[44rem] overflow-x-clip px-5 pt-24 pb-16 sm:px-6 sm:pt-28">
      <header className="space-y-2">
        <h1
          {...routeEnterProps("header", 0)}
          className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--bh-ink)] sm:text-[24px]"
        >
          {t("title")}
        </h1>
        <p
          {...routeEnterProps("meta", 1)}
          className="text-[14px] leading-relaxed text-[var(--bh-muted)]"
        >
          {t("subtitle")}
        </p>
      </header>

      <section aria-label={t("title")} className="mt-11 sm:mt-13">
        {projects.length === 0 ? (
          <p {...routeEnterProps("meta", 2)} className="py-16 text-sm text-[var(--bh-muted)]">
            {t("empty")}
          </p>
        ) : (
          <ul className={styles.grid}>
            {projects.map((project, index) => {
              const { name, desc } = projectCopy(project, locale);
              const host = extractHost(project.href);
              return (
                <li
                  key={project.id}
                  {...routeEnterProps("item", 2 + index)}
                  className={styles.cell}
                >
                  <a
                    href={project.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.item}
                  >
                    <span className={styles.top}>
                      <span className={styles.icon}>
                        <ProjectIcon icon={project.icon} thumbhash={project.thumbhash} />
                      </span>
                      <span className={styles.host}>
                        <span className={styles.domain}>{host}</span>
                        <TablerArrowUpRight aria-hidden="true" className={styles.arrow} />
                      </span>
                    </span>

                    <span className={styles.content}>
                      <span className={styles.name}>{name}</span>
                      <p className={styles.desc}>{desc}</p>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div {...routeEnterProps("meta", 2 + Math.min(projects.length, 8))} className="mt-14">
        <a
          href="https://github.com/HoshinoSuzumi"
          target="_blank"
          rel="noopener noreferrer"
          className={styles.githubLink}
        >
          <TablerBrandGithub aria-hidden="true" className={styles.githubIcon} />
          <span>{t("more_on_github")}</span>
          <TablerArrowUpRight aria-hidden="true" className={styles.arrow} />
        </a>
      </div>

      <Footer />
    </main>
  );
}
