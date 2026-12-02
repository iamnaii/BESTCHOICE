import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

// findBy*/waitFor ค่าเริ่มต้น 1 วิ สั้นเกินเมื่อรันทั้งชุดบนเครื่องเล็ก (หน้า lazy + query ช้าลง)
configure({ asyncUtilTimeout: 4000 });
