export function getProductPrice(product) {
  const price = Number(product.price);
  const solde = Number(product.solde);

  return Number.isFinite(solde) && solde > 0 && solde < price ? solde : price;
}
