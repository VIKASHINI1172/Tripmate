import { Feedback, FEEDBACK_CATEGORIES } from '../models/Feedback.js';
import { User } from '../models/User.js';
import { AppValidationError, isValidObjectId, sanitizeString } from '../utils/validators.js';

export async function submitFeedback(req, res, next) {
  try {
    const rawCategory = sanitizeString(req.body.category, {
      required: true,
      maxLength: 60,
      fieldName: 'Feedback category',
    });
    if (!FEEDBACK_CATEGORIES.includes(rawCategory)) {
      throw new AppValidationError('Please select a valid feedback category.');
    }

    const subject = sanitizeString(req.body.subject, {
      required: true,
      maxLength: 140,
      fieldName: 'Feedback subject',
    });
    if (subject.length < 3) {
      throw new AppValidationError('Feedback subject must be at least 3 characters long.');
    }

    const description = sanitizeString(req.body.description, {
      required: true,
      maxLength: 2500,
      fieldName: 'Feedback description',
    });
    if (description.length < 10) {
      throw new AppValidationError('Please provide at least 10 characters describing your feedback.');
    }

    const user = await User.findById(req.user.userId).select('_id name accountId').lean();
    if (!user) {
      return res.status(401).json({ ok: false, message: 'User session is invalid. Please sign in again.' });
    }

    // Force status to 'New' and derive identity strictly from authenticated DB user
    const feedback = await Feedback.create({
      userId: user._id,
      submittedByName: user.name,
      submittedByAccountId: user.accountId || '',
      category: rawCategory,
      subject,
      description,
      status: 'New',
    });

    res.status(201).json({
      ok: true,
      message: 'Thank you for sharing your feedback! Our team will review it soon.',
      feedback: {
        id: String(feedback._id),
        category: feedback.category,
        subject: feedback.subject,
        status: feedback.status,
        createdAt: feedback.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyFeedbackById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid feedback ID.');
    }

    const item = await Feedback.findOne({ _id: id, userId: req.user.userId }).lean();
    if (!item) {
      return res.status(404).json({ ok: false, message: 'Feedback submission not found.' });
    }

    res.json({
      ok: true,
      feedback: {
        id: String(item._id),
        category: item.category,
        subject: item.subject,
        description: item.description,
        status: item.status,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      },
    });
  } catch (err) {
    next(err);
  }
}
