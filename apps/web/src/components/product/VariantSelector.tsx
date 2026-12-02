import { colorDisplayName } from '@installment/shared';
import { cn } from '@/lib/utils';

/* ─── Predefined variants for Apple products (BESTCHOICE) ─── */

const IPHONE_COLOR_SWATCHES = [
  { value: 'Black', hex: '#1d1d1f' },
  { value: 'White', hex: '#f5f5f7' },
  { value: 'Blue', hex: '#4169a5' },
  { value: 'Red', hex: '#c41e3a' },
  { value: 'Green', hex: '#4a6741' },
  { value: 'Purple', hex: '#7b6e8d' },
  { value: 'Yellow', hex: '#f9e200' },
  { value: 'Pink', hex: '#f9c2cb' },
  { value: 'Natural Titanium', hex: '#a8a49d' },
  { value: 'Blue Titanium', hex: '#3d4654' },
  { value: 'Black Titanium', hex: '#3a3a3c' },
  { value: 'White Titanium', hex: '#e3dcd2' },
  { value: 'Desert Titanium', hex: '#c4a882' },
];

/**
 * ตัวเลือกสี — `value` = ชื่อสีอังกฤษ (ค่าที่บันทึกลง `product.color` ห้ามเปลี่ยน) ·
 * `label` = "Black (สีดำ)" จากตารางกลาง `COLOR_THAI_NAMES` ผ่าน `colorDisplayName`
 * (คำตัดสินเจ้าของ 2 ธ.ค. 2569 — ชื่อไทยแก้ที่ตารางเดียวใน packages/shared)
 */
export const IPHONE_COLORS = IPHONE_COLOR_SWATCHES.map((c) => ({
  ...c,
  label: colorDisplayName(c.value) ?? c.value,
}));

export const STORAGE_OPTIONS = [
  '64GB', '128GB', '256GB', '512GB', '1TB',
];

export const IPAD_STORAGE_OPTIONS = [
  '64GB', '128GB', '256GB', '512GB', '1TB', '2TB',
];

/* ─── Color Selector ─── */

interface ColorSelectorProps {
  value: string;
  onChange: (value: string) => void;
  colors?: typeof IPHONE_COLORS;
}

export function ColorSelector({ value, onChange, colors = IPHONE_COLORS }: ColorSelectorProps) {
  const isCustom = value && !colors.some((c) => c.value === value);

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-2">
        {colors.map((color) => (
          <button data-ui-control="button"
            key={color.value}
            type="button"
            onClick={() => onChange(color.value)}
            className={cn(
              'flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all',
              value === color.value
                ? 'border-primary bg-primary/5 text-primary ring-2 ring-primary/20'
                : 'border-border hover:border-input text-foreground',
            )}
          >
            <span
              className="size-4 rounded-full border border-border/50 shrink-0"
              style={{ backgroundColor: color.hex }}
            />
            {color.label}
          </button>
        ))}
      </div>
      {/* Custom input fallback */}
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="หรือพิมพ์สีเอง..."
        className={cn(
          'w-full px-3 py-2 border border-input rounded-lg text-sm placeholder:text-muted-foreground/60',
          isCustom && 'border-primary ring-2 ring-primary/20',
        )}
      />
    </div>
  );
}

/* ─── Storage Selector ─── */

interface StorageSelectorProps {
  value: string;
  onChange: (value: string) => void;
  options?: string[];
}

export function StorageSelector({ value, onChange, options = STORAGE_OPTIONS }: StorageSelectorProps) {
  const isCustom = value && !options.includes(value);

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-2">
        {options.map((opt) => (
          <button data-ui-control="button"
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={cn(
              'px-3 py-1.5 rounded-lg border text-xs font-medium transition-all',
              value === opt
                ? 'border-primary bg-primary/5 text-primary ring-2 ring-primary/20'
                : 'border-border hover:border-input text-foreground',
            )}
          >
            {opt}
          </button>
        ))}
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="หรือพิมพ์ความจุเอง..."
        className={cn(
          'w-full px-3 py-2 border border-input rounded-lg text-sm placeholder:text-muted-foreground/60',
          isCustom && 'border-primary ring-2 ring-primary/20',
        )}
      />
    </div>
  );
}
