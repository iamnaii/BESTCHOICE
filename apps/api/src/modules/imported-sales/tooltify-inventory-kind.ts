/** Explicit source exceptions verified against the full Tooltify receipt/sales exports.
 * Unknown names remain unknown; a discount is not a physical inventory movement.
 */
export function tooltifyInventoryKind(
  category: string,
  name: string,
): 'devices' | 'accessories' | 'unknown' | 'non-stock' {
  if (name.trim() === 'ส่วนลดลูกค้าต่างจังหวัด' && category.trim() === 'Accessories')
    return 'non-stock';
  if (name.trim() === 'ส่วนลดเงินดาวน์ 500' && ['', '-'].includes(category.trim()))
    return 'non-stock';
  if (
    ['iPhone มือ 1', 'iPhone มือ 2', 'iPhone มือ 2 (เครื่องนอก)', 'iPad มือ 1'].includes(
      category.trim(),
    )
  )
    return 'devices';
  if (category.trim() === 'Accessories') return 'accessories';
  if (
    ['', '-'].includes(category.trim()) &&
    [
      'iPhone 15 Pro Max 256GB Natural Titanium (สีเทา)',
      'iPhone 16 Pro Max 512GB White Titanium (สีขาว)',
      'iPhone 15 Plus 128GB Black (สีดำ)',
    ].includes(name.trim())
  )
    return 'devices';
  return 'unknown';
}
