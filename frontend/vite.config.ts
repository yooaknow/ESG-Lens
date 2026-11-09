import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 개발 중에는 /api 요청을 로컬 FastAPI 서버(8000번 포트)로 넘긴다.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    // SEED Design 스니펫의 개발용 경고 분기에 쓰인다.
    'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development'),
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
}))
