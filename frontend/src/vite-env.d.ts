/// <reference types="vite/client" />

// SEED Design 스니펫이 개발 환경 경고에 쓰는 값. 실제 값은 vite.config.ts의 define으로 채운다.
declare const process: { env: { NODE_ENV?: string } };
