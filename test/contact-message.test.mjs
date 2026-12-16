import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import ContactMessage from "../models/ContactMessage.js";
import { createContactMessage } from "../controllers/contact.controller.js";
import contactRoutes from "../routes/contact.routes.js";
import { validateContactSubmission } from "../utils/contactMessage.js";

test("contact submission validates and normalizes user details", () => {
  const result = validateContactSubmission({
    fullName: "  Alex Client  ",
    email: "  CLIENT@EXAMPLE.COM ",
    subject: "Order issue",
    message: "  I have a question about my delivery.  ",
    orderNumber: "not-used",
  });

  assert.deepEqual(result, {
    value: {
      fullName: "Alex Client",
      email: "client@example.com",
      subject: "Order issue",
      message: "I have a question about my delivery.",
    },
  });
});

test("contact submission rejects invalid email, subjects, and short messages", () => {
  const base = {
    fullName: "Alex Client",
    email: "client@example.com",
    subject: "Order issue",
    message: "This is a valid message.",
  };

  assert.match(validateContactSubmission({ ...base, email: "invalid" }).error, /email address/);
  assert.match(validateContactSubmission({ ...base, subject: "Other\r\nBcc:spam" }).error, /subject/);
  assert.match(validateContactSubmission({ ...base, message: "short" }).error, /10 and 2000/);
});

test("contact submission accepts an optional valid phone number", () => {
  const result = validateContactSubmission({
    fullName: "Alex Client",
    email: "client@example.com",
    phone: " +216 20 123 456 ",
    subject: "Other",
    message: "I would like to ask a question.",
  });

  assert.equal(result.value.phone, "+216 20 123 456");
  assert.match(
    validateContactSubmission({
      fullName: "Alex Client",
      email: "client@example.com",
      phone: "not a phone",
      subject: "Other",
      message: "I would like to ask a question.",
    }).error,
    /phone number/
  );
});

test("contact submission is saved for the team without sending email", async (t) => {
  let savedValue;
  t.mock.method(ContactMessage, "create", async (value) => {
    savedValue = value;
    return value;
  });

  const response = {
    statusCode: null,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await createContactMessage({
    body: {
      fullName: "Alex Client",
      email: "client@example.com",
      subject: "Order issue",
      message: "I have a question about my delivery.",
    },
  }, response);

  assert.equal(response.statusCode, 201);
  assert.match(response.body.message, /sent to the Tirjet team/);
  assert.equal(savedValue.email, "client@example.com");
});

test("contact message management routes require authentication", async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/contact", contactRoutes);

  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, "127.0.0.1", () => resolve(listeningServer));
  });

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/contact`;
    const listResponse = await fetch(baseUrl);
    const statusResponse = await fetch(`${baseUrl}/507f1f77bcf86cd799439011/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved" }),
    });
    const deleteResponse = await fetch(`${baseUrl}/507f1f77bcf86cd799439011`, {
      method: "DELETE",
    });

    assert.equal(listResponse.status, 401);
    assert.equal(statusResponse.status, 401);
    assert.equal(deleteResponse.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
