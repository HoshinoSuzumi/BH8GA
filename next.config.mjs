import withNextIntl from "next-intl/plugin";

/** @type {import('next').NextConfig} */
const nextConfig = withNextIntl("./i18n.ts")({});

export default nextConfig;
