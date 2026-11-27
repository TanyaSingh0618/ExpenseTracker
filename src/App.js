import React, { useEffect, useState } from 'react';
import './App.css';
import Expenses from './Component/Expenses/Expenses';
import NewExpenses from './Component/Expenses/NewExpense/NewExpenses';
import AuthScreen from './Component/Auth/AuthScreen';
import { api } from './api';

const storageKey = 'et_auth';

function readAuth() {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  } catch (err) {
    return null;
  }
}

function withDates(expenses) {
  return expenses.map((expense) => ({ ...expense, date: new Date(expense.date) }));
}

function App() {
  const [auth, setAuth] = useState(readAuth);
  const [expenseItems, setExpenseItems] = useState([]);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!auth) return undefined;
    let cancelled = false;
    api('/api/expenses', { auth })
      .then((expenses) => {
        if (!cancelled) {
          setExpenseItems(withDates(expenses));
          setLoadError('');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) {
          sessionStorage.removeItem(storageKey);
          setAuth(null);
        } else {
          setLoadError(err.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [auth]);

  const signIn = (nextAuth) => {
    sessionStorage.setItem(storageKey, JSON.stringify(nextAuth));
    setAuth(nextAuth);
  };

  const logout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', auth });
    } catch (err) {
      // A failed logout still drops the local credential.
    }
    sessionStorage.removeItem(storageKey);
    setAuth(null);
    setExpenseItems([]);
  };

  const handleApiError = (err) => {
    if (err.status === 401) {
      sessionStorage.removeItem(storageKey);
      setAuth(null);
      setExpenseItems([]);
      setLoadError('');
    } else {
      setLoadError(err.message);
    }
  };

  const AddExpenseData = async (expense) => {
    try {
      const saved = await api('/api/expenses', {
        method: 'POST',
        auth,
        body: {
          title: expense.title,
          amount: expense.amount,
          date: expense.date,
        },
      });
      setExpenseItems((prev) => [{ ...saved, date: new Date(saved.date) }, ...prev]);
      setLoadError('');
    } catch (err) {
      handleApiError(err);
    }
  };

  const deleteExpense = async (id) => {
    try {
      await api(`/api/expenses/${id}`, { method: 'DELETE', auth });
      setExpenseItems((prev) => prev.filter((expense) => expense.id !== id));
      setLoadError('');
    } catch (err) {
      handleApiError(err);
    }
  };

  if (!auth) {
    return (
      <div className="App-header">
        <AuthScreen onAuthenticated={signIn} />
      </div>
    );
  }

  return (
    <div className="App-header">
      <div className="topbar">
        <span>{auth.email} · {auth.mode}</span>
        <button type="button" onClick={logout}>Logout</button>
      </div>
      {loadError && <p>{loadError}</p>}
      <NewExpenses onAddExpense={AddExpenseData} />
      <Expenses data={expenseItems} onDelete={deleteExpense} />
    </div>
  );
}

export default App;
