import mongoose from "mongoose";
import dotenv from "dotenv";
import ArtisanProfile from "../models/ArtisanProfile.js";
import Product from "../models/Product.js";
import Order from "../models/Order.js";
import ProductView from "../models/ProductView.js";
import connectDB from "../config/db.js";

dotenv.config();

async function createIndexes() {
  try {
    await connectDB();
    console.log("Connected to MongoDB");

    // Product indexes for analytics
    console.log("Creating Product indexes...");
    await Product.collection.createIndex({ artisan: 1 });
    await Product.collection.createIndex({ artisan: 1, isApproved: 1 });
    await Product.collection.createIndex({ artisan: 1, createdAt: -1 });
    await Product.collection.createIndex({ artisan: 1, views: -1 });
    await Product.collection.createIndex({ category: 1, artisan: 1 });
    await Product.collection.createIndex({ createdAt: -1 });
    console.log("Product indexes created");

    // Order indexes for analytics
    console.log("Creating Order indexes...");
    await Order.collection.createIndex({ "items.product": 1 });
    await Order.collection.createIndex({ status: 1 });
    await Order.collection.createIndex({ status: 1, createdAt: -1 });
    await Order.collection.createIndex({ "items.product": 1, status: 1 });
    await Order.collection.createIndex({ "items.product": 1, status: 1, createdAt: -1 });
    await Order.collection.createIndex({ createdAt: -1 });
    await Order.collection.createIndex({ user: 1, createdAt: -1 });
    console.log("Order indexes created");

    // ArtisanProfile indexes
    console.log("Creating ArtisanProfile indexes...");
    await ArtisanProfile.collection.createIndex({ user: 1 });
    await ArtisanProfile.collection.createIndex({ isApproved: 1 });
    await ArtisanProfile.collection.createIndex({ isApproved: 1, rank: 1 });
    await ArtisanProfile.collection.createIndex({ region: 1 });
    await ArtisanProfile.collection.createIndex({ specialite: 1 });
    console.log("ArtisanProfile indexes created");

    // ProductView indexes (already has unique index on product+identifier)
    console.log("Creating ProductView indexes...");
    await ProductView.collection.createIndex({ product: 1 });
    await ProductView.collection.createIndex({ createdAt: -1 });
    console.log("ProductView indexes created");

    console.log("All analytics indexes created successfully!");
    process.exit(0);
  } catch (error) {
    console.error("Error creating indexes:", error);
    process.exit(1);
  }
}

createIndexes();
