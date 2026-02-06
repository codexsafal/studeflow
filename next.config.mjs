/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    env: {
        // Only expose non-sensitive env vars to client if needed
    },
};

export default nextConfig;
