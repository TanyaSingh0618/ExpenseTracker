require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Expense = require('./models/Expense');
const redis = require('./redis');

const people = [
  {
    email: 'ada@example.com',
    password: 'password123',
    expenses: [
      { title: 'tv', amount: 200, date: new Date(2023, 0, 20) },
      { title: 'soap', amount: 50, date: new Date(2023, 3, 20) },
      { title: 'car Insurance', amount: 260, date: new Date(2023, 5, 2) },
      { title: 'rent', amount: 400, date: new Date(2023, 6, 1) },
    ],
  },
  {
    email: 'byron@example.com',
    password: 'password123',
    expenses: [
      { title: 'laptop', amount: 900, date: new Date(2023, 2, 11) },
      { title: 'coffee', amount: 4, date: new Date(2023, 8, 3) },
    ],
  },
];

async function seedUser(person, passwordHash) {
  const user = await User.findOneAndUpdate(
    { email: person.email },
    { email: person.email, passwordHash },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  await Expense.deleteMany({ userId: user._id });
  await Expense.insertMany(person.expenses.map((expense) => ({ ...expense, userId: user._id })));
  return user;
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/expense-tracker');
  const passwordHash = await bcrypt.hash('password123', 10);
  for (const person of people) {
    await seedUser(person, passwordHash);
    console.log(`seeded ${person.email}`);
  }
  await mongoose.disconnect();
  redis.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
