import { useParams } from 'react-router';
import ProductDetailPage from './ProductDetailPage';
import ModelPage from './ModelPage';

/** id สินค้าเป็น UUID เสมอ (`@default(uuid())`) — นอกนั้นคือ slug ของหน้ารุ่น */
const PRODUCT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/products/:id` — react-router ประกาศสอง pattern บนช่องเดียวกันไม่ได้ จึงเลือกหน้าจากรูปแบบของช่อง */
export default function ProductRoute() {
  const { id } = useParams<{ id: string }>();
  return id && PRODUCT_ID.test(id) ? <ProductDetailPage /> : <ModelPage />;
}
