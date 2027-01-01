import { getRequestConfig } from "next-intl/server";
import { defaultLocale, locales } from "./navigation";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = requested && locales.includes(requested) ? requested : defaultLocale;

  const [baseMessages, postEditorMessages] = await Promise.all([
    import(`./intl/${locale}.json`).then((mod) => mod.default),
    import(`./intl/post-editor.${locale}.json`).then((mod) => mod.default),
  ]);

  return {
    locale,
    messages: {
      ...baseMessages,
      postEditor: postEditorMessages,
    },
  };
});
