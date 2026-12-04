import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import FlexBubblePreview from './FlexBubblePreview';

describe('FlexBubblePreview', () => {
  it('renders text spans in place of the plain fallback', () => {
    render(
      <FlexBubblePreview
        flex={{
          type: 'bubble',
          body: {
            type: 'box',
            layout: 'vertical',
            contents: [{
              type: 'text',
              text: '89% → 87%',
              contents: [
                { type: 'span', text: '89%', color: '#526159' },
                { type: 'span', text: ' → ', color: '#526159' },
                { type: 'span', text: '87%', color: '#814615', weight: 'bold' },
              ],
            }],
          },
        }}
      />,
    );
    const after = screen.getByText('87%');
    expect(after).toHaveStyle({ fontWeight: '700' });
    expect(screen.getByText('89%')).toBeInTheDocument();
    expect(screen.queryByText('89% → 87%')).not.toBeInTheDocument();
  });

  it('still renders plain text nodes', () => {
    render(<FlexBubblePreview flex={{ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: 'สวัสดี' }] } }} />);
    expect(screen.getByText('สวัสดี')).toBeInTheDocument();
  });
});
