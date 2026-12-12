import { getVisibleCards } from "@/lib/visible-cards";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { visibleProjects } from "@/lib/project-store";
import { projectCopy } from "@/lib/projects";
import { ProjectIcon } from "@/components/ProjectIcon";
import { saira } from "./fonts";
import styles from "./Home.module.scss";
import Main, { Arrow } from "./Main";
import { getPublishedPosts } from "@/app/actions/posts";
import { estimateReadingTime } from "@/lib/estimateReadingTime";

export const revalidate = 900;

async function recentPosts() {
  const posts = await getPublishedPosts(5);
  return posts.map(({ title, slug, date, content }) => ({
    title,
    slug,
    date,
    minutes: Math.max(1, estimateReadingTime(content)),
  }));
}

async function renderPortfolio(locale: string) {
  const [projects, t] = await Promise.all([
    visibleProjects(),
    getTranslations({ locale, namespace: "home" }),
  ]);
  if (!projects.length) return null;
  return (
    <section>
      <div className={styles.heading}>
        <h2>{t("works")}</h2>
        <a href="https://github.com/HoshinoSuzumi" target="_blank" rel="noreferrer">
          GitHub <Arrow external />
        </a>
      </div>
      <ul className={styles.projects}>
        {projects.map((project) => {
          const { name, desc } = projectCopy(project, locale);
          return (
            <li key={project.id}>
              <a href={project.href} target="_blank" rel="noreferrer">
                <div className={styles.logo}>
                  <ProjectIcon icon={project.icon} thumbhash={project.thumbhash} />
                </div>
                <Arrow external />
                <h3 className={saira.className}>{name}</h3>
                <p>{desc}</p>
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
  const [posts, portfolio, cards] = await Promise.all([
    recentPosts(),
    renderPortfolio(locale),
    getVisibleCards(),
  ]);
  return <Main posts={posts} portfolio={portfolio} cards={cards} />;
}
