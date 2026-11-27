const express = require('express');
const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

function present(doc) {
  return {
    id: doc._id.toString(),
    title: doc.title,
    amount: doc.amount,
    date: doc.date,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const docs = await Expense.find({ userId: req.user.id }).sort({ date: -1 }).lean();
    res.json(docs.map(present));
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim();
    const amount = Number(req.body.amount);
    const date = new Date(req.body.date);
    if (!title || !Number.isFinite(amount) || amount < 0 || Number.isNaN(date.getTime())) {
      return res.status(400).json({ error: 'title, non-negative amount, and date are required' });
    }
    const doc = await Expense.create({
      userId: req.user.id,
      title,
      amount,
      date,
    });
    res.status(201).json(present(doc));
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'not found' });
    const updates = {};
    if (req.body.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title) return res.status(400).json({ error: 'title cannot be empty' });
      updates.title = title;
    }
    if (req.body.amount !== undefined) {
      const amount = Number(req.body.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        return res.status(400).json({ error: 'amount must be a non-negative number' });
      }
      updates.amount = amount;
    }
    if (req.body.date !== undefined) {
      const date = new Date(req.body.date);
      if (Number.isNaN(date.getTime())) {
        return res.status(400).json({ error: 'date must be valid' });
      }
      updates.date = date;
    }
    const doc = await Expense.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      updates,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ error: 'not found' });
    res.json(present(doc));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'not found' });
    const doc = await Expense.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    if (!doc) return res.status(404).json({ error: 'not found' });
    res.json(present(doc));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
