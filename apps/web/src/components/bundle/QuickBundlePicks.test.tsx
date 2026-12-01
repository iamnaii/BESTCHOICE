import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import QuickBundlePicks from './QuickBundlePicks';
import type { BundleProduct } from './BundleSearch';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ default: { get } }));

/** One grouped row per kind, as `GET /products?groupCompatible=true` returns it. */
function kindRow(
  id: string,
  name: string,
  available: number,
  unitCount = available,
): BundleProduct {
  const unitIds = Array.from({ length: Math.min(unitCount, 20) }, (_, i) =>
    i === 0 ? id : `${id}-${i}`,
  );
  return {
    id,
    name,
    brand: 'Apple',
    model: 'iPhone 15',
    category: 'ACCESSORY',
    imeiSerial: null,
    compatibleGroup: { key: JSON.stringify([name]), available, unitIds },
  };
}
const film = kindRow('film-1', 'ฟิล์ม iPhone 15', 1);
const caseOne = kindRow('case-1', 'เคส iPhone 15', 12);
const caseTwo = kindRow('case-2', 'เคสกันกระแทก iPhone 15', 3);

function Harness({
  branchId = 'b1',
  disabled = false,
  onAddSpy,
}: {
  branchId?: string;
  disabled?: boolean;
  onAddSpy?: (p: BundleProduct) => void;
}) {
  const [selected, setSelected] = useState<BundleProduct[]>([]);
  return (
    <>
      <QuickBundlePicks
        branchId={branchId}
        device={{ id: 'phone-15', brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW' }}
        excludeIds={selected.map((p) => p.id)}
        disabled={disabled}
        onAdd={(p) => {
          onAddSpy?.(p);
          setSelected((old) => [...old, p]);
        }}
        onSearch={() => undefined}
      />
      <output aria-label="ของแถมที่เลือก">{selected.map((p) => p.name).join(', ')}</output>
      <button onClick={() => setSelected([])}>นำออก</button>
    </>
  );
}
function renderPicks(props: Parameters<typeof Harness>[0] = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Harness {...props} />
    </QueryClientProvider>,
  );
}
function serve(bySearch: Record<string, BundleProduct[]>) {
  get.mockImplementation(async (_url, { params }) => {
    const products = bySearch[params.search] ?? [];
    return { data: { data: products, total: products.length } };
  });
}
beforeEach(() => {
  get.mockReset();
  serve({ ฟิล์ม: [film], เคส: [caseOne, caseTwo] });
});
describe('POS quick freebies', () => {
  it('asks the server for one row per kind (groupCompatible) with room for 20 kinds', async () => {
    renderPicks();
    await waitFor(() => expect(screen.getByRole('button', { name: /ฟิล์ม/ })).toBeEnabled());
    expect(get).toHaveBeenCalledWith('/products', {
      params: {
        search: 'ฟิล์ม',
        branchId: 'b1',
        category: 'ACCESSORY',
        status: 'IN_STOCK',
        limit: '20',
        compatibleWithProductId: 'phone-15',
        groupCompatible: 'true',
      },
    });
  });
  it('tells the salesperson one tap gives one matching unit', () => {
    renderPicks();
    expect(
      screen.getByText('กดแล้วได้ของตรงรุ่น 1 ชิ้นทันที ไม่ต้องเลือกชิ้น'),
    ).toBeInTheDocument();
  });
  it('adds the last in-stock unit in one click, blocks duplicate selection, and allows removal/re-add', async () => {
    renderPicks();
    const pick = screen.getByRole('button', { name: /ฟิล์ม/ });
    await waitFor(() => expect(pick).toBeEnabled());
    fireEvent.click(pick);
    expect(screen.getByLabelText('ของแถมที่เลือก')).toHaveTextContent(film.name);
    expect(pick).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'นำออก' }));
    expect(pick).toBeEnabled();
    fireEvent.click(pick);
    expect(screen.getByLabelText('ของแถมที่เลือก')).toHaveTextContent(film.name);
  });
  it('one kind with 12 units: one tap adds the first-received unit without a list', async () => {
    const films = kindRow('film-a', 'ฟิล์มกระจก iPhone 15', 12);
    serve({ ฟิล์ม: [films] });
    const onAddSpy = vi.fn();
    renderPicks({ onAddSpy });
    const pick = screen.getByRole('button', { name: /ฟิล์ม/ });
    await waitFor(() => expect(pick).toBeEnabled());
    fireEvent.click(pick);
    expect(onAddSpy).toHaveBeenCalledTimes(1);
    expect(onAddSpy.mock.calls[0][0].id).toBe(films.compatibleGroup!.unitIds[0]);
    expect(screen.queryByText(/เลือกแบบที่จะแถม/)).not.toBeInTheDocument();
  });
  it('several kinds: opens one row per kind with how many are left, and adds a unit of the tapped kind', async () => {
    const onAddSpy = vi.fn();
    renderPicks({ onAddSpy });
    const pick = screen.getByRole('button', { name: 'เคส' });
    await waitFor(() => expect(pick).toBeEnabled());
    fireEvent.click(pick);
    expect(onAddSpy).not.toHaveBeenCalled();
    expect(screen.getByText('เคสสำหรับรุ่นนี้มี 2 แบบ เลือกแบบที่จะแถม')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /เคส iPhone 15.*เหลือ 12 ชิ้น/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /เคสกันกระแทก iPhone 15.*เหลือ 3 ชิ้น/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ค้นหาเคสเพิ่มเติม/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /เคส iPhone 15.*เหลือ 12 ชิ้น/ }));
    expect(onAddSpy).toHaveBeenCalledTimes(1);
    expect(onAddSpy.mock.calls[0][0]).toMatchObject({
      id: caseOne.compatibleGroup!.unitIds[0],
      name: caseOne.name,
    });
    expect(screen.queryByText(/เลือกแบบที่จะแถม/)).not.toBeInTheDocument();
  });
  it('a kind already given once: the shortcut opens the list (no silent second add) and adds the next unit', async () => {
    const films = kindRow('film-a', 'ฟิล์มกระจก iPhone 15', 12);
    serve({ ฟิล์ม: [films] });
    const onAddSpy = vi.fn();
    renderPicks({ onAddSpy });
    const pick = screen.getByRole('button', { name: /ฟิล์ม/ });
    await waitFor(() => expect(pick).toBeEnabled());
    fireEvent.click(pick);
    expect(onAddSpy.mock.calls[0][0].id).toBe(films.compatibleGroup!.unitIds[0]);
    fireEvent.click(pick);
    expect(onAddSpy).toHaveBeenCalledTimes(1);
    const row = screen.getByRole('button', { name: /ฟิล์มกระจก iPhone 15.*เหลือ 11 ชิ้น/ });
    fireEvent.click(row);
    expect(onAddSpy).toHaveBeenCalledTimes(2);
    expect(onAddSpy.mock.calls[1][0]).toMatchObject({
      id: films.compatibleGroup!.unitIds[1],
      imeiSerial: null,
    });
  });
  it('rejects an unrelated model even if a stale server result contains it', async () => {
    get.mockResolvedValue({
      data: { data: [{ ...film, model: 'iPhone 15 Pro', name: 'ฟิล์ม iPhone 15 Pro' }], total: 1 },
    });
    renderPicks();
    expect(await screen.findByRole('button', { name: 'ฟิล์ม ไม่มีตรงรุ่น' })).toBeDisabled();
    expect(screen.getByLabelText('ของแถมที่เลือก')).toBeEmptyDOMElement();
  });
  it('requires a main-product branch and never suggests stock from all branches', () => {
    renderPicks({ branchId: '' });
    expect(get).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ฟิล์ม' })).toBeDisabled();
  });
  it('disables unavailable stock and all actions while submitting', async () => {
    renderPicks({ disabled: true });
    expect(await screen.findByRole('button', { name: 'ชุดชาร์จ ไม่มีตรงรุ่น' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'ฟิล์ม' })).toBeDisabled();
  });
  it('provides retry on a failed stock request', async () => {
    get.mockRejectedValueOnce(new Error('offline'));
    renderPicks();
    fireEvent.click(await screen.findByRole('button', { name: 'ฟิล์ม ลองใหม่' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'ฟิล์ม' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'ฟิล์ม' }));
    expect(screen.getByLabelText('ของแถมที่เลือก')).toHaveTextContent(film.name);
  });
  it('offers a search link only when the model has more than 20 kinds', async () => {
    get.mockImplementation(async (_url, { params }) =>
      params.search === 'เคส'
        ? { data: { data: [caseOne, caseTwo], total: 21 } }
        : { data: { data: [], total: 0 } },
    );
    renderPicks();
    const pick = screen.getByRole('button', { name: 'เคส' });
    await waitFor(() => expect(pick).toBeEnabled());
    fireEvent.click(pick);
    expect(
      screen.getByRole('button', { name: 'ค้นหาเคสเพิ่มเติมสำหรับรุ่นนี้' }),
    ).toBeInTheDocument();
  });
});
