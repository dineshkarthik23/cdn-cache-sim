import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LearnPage from './LearnPage';

describe('LearnPage', () => {
  it('explains fundamentals, policy costs, and cache use cases', () => {
    render(<LearnPage onNavigate={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'The fundamentals' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Typical operation costs' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'From the browser edge to the origin' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /request looks up a key in the cache/i })).toBeInTheDocument();
  });

  it('demonstrates miss, hit, and clearing without mutating the simulator', () => {
    render(<LearnPage onNavigate={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Request article.html' }));
    expect(screen.getByRole('status')).toHaveTextContent('Miss');

    fireEvent.click(screen.getByRole('button', { name: 'Request article.html' }));
    expect(screen.getByRole('status')).toHaveTextContent('Hit');
    expect(screen.getByRole('listitem')).toHaveTextContent('article.html');

    fireEvent.click(screen.getByRole('button', { name: 'Clear demo cache' }));
    expect(screen.getByText('Empty · make a request to populate it.')).toBeInTheDocument();
  });

  it('links the guide to policy comparison', () => {
    const onNavigate = vi.fn();
    render(<LearnPage onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare policies' }));
    expect(onNavigate).toHaveBeenCalledWith('compare');
  });
});
