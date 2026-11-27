import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';

test('renders the sign in form with all three auth options and denylist default', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  const select = screen.getByLabelText(/auth option/i);
  expect(select).toHaveValue('denylist');
  expect(screen.getByRole('option', { name: /stateless jwt/i })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: /redis-backed session/i })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: /short-lived jwt \+ redis denylist/i })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /register instead/i }));
  expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument();
});
