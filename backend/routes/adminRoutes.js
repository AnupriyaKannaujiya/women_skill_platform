const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const {
  getAllUsers,
  deleteUser,
  getDashboardStats,
  toggleUserBlock,
  getAllBookings,
  getAllReviews,
  deleteReview,
} = require("../controllers/adminController");
const {
  getMessages,
  setMessageRead,
  deleteMessage,
} = require("../controllers/contactController");
const {
  listVerifications,
  getDocumentLink,
  decideVerification,
} = require("../controllers/verificationController");
const { listReports, resolveReport } = require("../controllers/customerFeedbackController");

const { getLiveVisits } = require("../controllers/visitTrackingController");

const router = express.Router();

router.get("/live-visits", authMiddleware, adminMiddleware, getLiveVisits);

router.get("/users", authMiddleware, adminMiddleware, getAllUsers);

router.delete("/users/:id", authMiddleware, adminMiddleware, deleteUser);

router.get("/dashboard", authMiddleware, adminMiddleware, getDashboardStats);

router.put(
  "/users/:id/block",
  authMiddleware,
  adminMiddleware,
  toggleUserBlock,
);

router.get("/bookings", authMiddleware, adminMiddleware, getAllBookings);

router.get("/reviews", authMiddleware, adminMiddleware, getAllReviews);

router.delete("/reviews/:id", authMiddleware, adminMiddleware, deleteReview);

router.get("/messages", authMiddleware, adminMiddleware, getMessages);

router.put("/messages/:id/read", authMiddleware, adminMiddleware, setMessageRead);

router.delete("/messages/:id", authMiddleware, adminMiddleware, deleteMessage);

router.get("/verifications", authMiddleware, adminMiddleware, listVerifications);

router.get("/verifications/:id/document", authMiddleware, adminMiddleware, getDocumentLink);

router.put("/verifications/:id", authMiddleware, adminMiddleware, decideVerification);

router.get("/reports", authMiddleware, adminMiddleware, listReports);

router.put("/reports/:id", authMiddleware, adminMiddleware, resolveReport);

module.exports = router;
