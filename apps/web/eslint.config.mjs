import next from "eslint-config-next";

const config = [...next, { ignores: [".next-build/**", "public/ocr/**", ".next/**", "node_modules/**", "tests/**"] }];
export default config;
