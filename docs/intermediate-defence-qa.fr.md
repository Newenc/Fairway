# Soutenance intermédiaire — questions probables et réponses

Fiche orale pour les trois membres de l'équipe. Elle décrit le code de `main`
après le redéploiement Base Sepolia du 6 novembre 2026. Vérifier le commit et
les adresses avant de la présenter. Les réponses « prévu » décrivent le plan,
pas une fonctionnalité disponible.

## Présentation en une minute

**Que fait Fairway ?** Un passager réserve une course et bloque le prix en USDC
dans un contrat. Un chauffeur voit la zone, la distance et son revenu net,
accepte avec une caution, signale son arrivée, puis démarre la course grâce au
secret montré par le passager sous forme de QR code. Cette partie, les
annulations et les délais avant la prise en charge sont implémentés. Le paiement
après la course, les litiges et le relais de messages restent à construire.

**Quelle est la démonstration ?** Deux comptes, passager et chauffeur, sur Base
Sepolia : commander, accepter, arriver et démarrer avec le QR. Une deuxième
course préparée montre l'annulation et le retrait. Si le réseau est lent, nous
passons au nœud local et le disons explicitement.

## Pourquoi ce choix technique ?

### 1. Pourquoi une blockchain plutôt qu'une base de données ?

Le contrat détient les fonds et applique des règles visibles : montant bloqué,
caution, délais et bénéficiaires. Une plateforme avec une seule base de données
pourrait modifier ces règles ou retenir les fonds. Ici, il n'y a ni fonction de
changement des frais, ni pause, ni mise à niveau du contrat. Ce choix a un coût :
frais de transaction, attente des confirmations et dépendance à Base et à USDC.

### 2. Est-ce vraiment décentralisé ?

La partie déjà implémentée ne donne pas au déployeur le pouvoir de changer les
paramètres ou de déplacer arbitrairement l'argent bloqué. Ce n'est pas un système
sans confiance : Circle peut geler l'USDC, Base peut retarder les transactions,
et le futur relais pourra retarder des messages. Le contrat actuel n'implémente
pas encore la sortie des fonds après une course démarrée ; nous ne présentons
donc pas ce parcours comme résolu.

### 3. Pourquoi USDC, et qui paie les frais de réseau ?

L'USDC donne une unité de compte plus stable que l'ETH pour afficher un prix et
une caution. Le passager et le chauffeur doivent quand même posséder de l'ETH
sur Base Sepolia pour payer le gas. L'émetteur USDC reste une dépendance : un gel
du jeton bloquerait aussi les transferts du contrat.

### 4. Pourquoi deux transactions « approuver puis commander/accepter » ?

L'ERC-20 ne permet pas au contrat de prélever l'USDC du portefeuille sans
autorisation. L'application demande `approve`, puis appelle `requestRide` ou
`acceptRide`. Elle vérifie l'autorisation existante pour éviter un nouvel
`approve` inutile. Une variante avec permis en une transaction est envisagée,
mais elle n'est pas implémentée.

### 5. Comment le chauffeur connaît-il son revenu avant d'accepter ?

La demande contient la zone approximative, la distance déclarée et
`driverNet`. L'interface chauffeur les montre avant le bouton « Accept ».
Le contrat vérifie que le revenu net atteint le minimum configuré et ne dépasse
pas le prix après la commission. **Limite actuelle :** la distance et le tarif
estimés viennent du navigateur du passager ; le contrat ne vérifie pas un trajet
réel ou une distance routière. C'est un point à traiter avant un service réel.

## Parcours et argent

### 6. Où va l'argent à la commande ?

`requestRide` transfère au contrat `fare + maxWaitFee`. Le chauffeur bloque
séparément `driverBond` à l'acceptation. Les règles d'annulation déjà codées
créditent les sommes dues dans `owed`; chaque bénéficiaire appelle `withdraw`
pour recevoir son USDC. Le règlement normal après la fin de course est encore
une fonction à implémenter.

### 7. Que se passe-t-il si personne n'accepte ?

Avant l'acceptation, le passager peut annuler et récupérer le montant bloqué.
Après `acceptWindow`, n'importe qui peut appeler `expire` : la demande passe à
`Cancelled` et le remboursement est crédité au passager. Il doit ensuite appeler
`withdraw`. Sur le déploiement de démonstration, la fenêtre d'acceptation est de
deux minutes.

### 8. Que se passe-t-il si le chauffeur est en retard ?

Le chauffeur fixe un ETA à l'acceptation, limité à cinq minutes sur la démo.
Il doit appeler `markArrived` avant `arriveDeadline`. Sinon, n'importe qui peut
appeler `driverLate` : le passager récupère son prix, sa provision d'attente et
la caution du chauffeur, via `owed` puis `withdraw`.

### 9. Qui peut annuler après l'acceptation ?

Le passager peut annuler gratuitement pendant la première minute sur la démo ;
ensuite une indemnité plafonnée est créditée au chauffeur. Si le chauffeur
annule, le passager reçoit le montant bloqué ainsi que sa caution. Une fois le
chauffeur arrivé, cette fonction d'annulation n'est plus disponible. Ces cas
sont testés dans `contracts/test/Ride.ts`.

### 10. Que se passe-t-il si le passager ne vient pas ou ne confirme pas la fin ?

La spécification prévoit `claimNoShow`, `claimCompleted`, une fenêtre de
contestation et des sorties après délai. **Ces fonctions retournent actuellement
`NotImplemented`.** Nous pouvons expliquer les règles prévues, mais nous ne
pouvons ni les démontrer ni promettre que le contrat déployé règle déjà ces cas.

### 11. Pourquoi créditer `owed` plutôt que payer immédiatement ?

Le bénéficiaire retire lui-même les fonds. Une transition d'état ne dépend donc
pas de la capacité du destinataire à recevoir un transfert à cet instant.
`withdraw` met le solde à zéro avant le transfert et utilise une protection
contre la réentrance. Le test de retrait après un règlement de fin de course
reste à écrire, car ce règlement n'existe pas encore.

## QR, données et sécurité

### 12. Pourquoi avoir abandonné le PIN à quatre chiffres ?

L'empreinte du secret est publique dès la demande. Avec seulement 10 000 PIN
possibles, un observateur peut tous les hacher hors chaîne et retrouver le bon.
L'application génère 32 octets aléatoires ; retrouver ce secret à partir de son
empreinte devient impraticable. Le QR est seulement un moyen commode de le
transmettre au chauffeur présent.

### 13. Que vérifie exactement `startRide` ?

La course doit être à l'état `Arrived`, l'appelant doit être le chauffeur
assigné, et `keccak256(abi.encode(pickupSecret))` doit correspondre à
`pickupCommit`. Le contrat calcule alors les minutes d'attente payantes, les
plafonne à `maxWaitFee` et passe à `InProgress`. Un mauvais secret échoue avant
la demande de signature grâce à la simulation côté interface, puis serait aussi
refusé par le contrat.

### 14. Le QR prouve-t-il que les deux personnes se sont rencontrées ?

Il prouve que le chauffeur possède le secret donné par le passager ; il ne
prouve pas une identité ni une position GPS. Une capture d'écran ou un partage
volontaire contourne l'idée de rencontre physique. Nous recommandons de ne
montrer le QR qu'à l'arrivée et le contrat ne permet qu'un seul démarrage par
course. Une preuve plus forte demanderait un mécanisme supplémentaire.

### 15. Que se passe-t-il si le passager perd le secret ?

Le navigateur l'enregistre localement avant la demande de transaction. Si le
passager change de navigateur, efface ses données ou perd l'appareil, le QR ne
peut pas être reconstruit depuis l'empreinte publique. L'interface avertit de
ce cas. Une sortie après délai ou un protocole de récupération est nécessaire
pour le produit complet ; la sortie après arrivée n'est pas encore implémentée.

### 16. Le stockage local du secret est-il parfaitement sûr ?

Non. Il évite de publier le secret sur la chaîne avant la prise en charge, mais
un navigateur compromis ou une faille XSS pourrait le lire. C'est un compromis
de prototype ; il faudrait auditer le frontend et définir une meilleure gestion
des secrets avant une mise en production.

### 17. Pourquoi ne pas publier l'adresse exacte sur la chaîne ?

La chaîne est publique et durable. Nous y inscrivons seulement une zone
geohash de cinq caractères, environ cinq kilomètres, et une distance. L'adresse
exacte et le chat sont prévus pour un relais hors chaîne (#25 et #26). Ce relais
n'est pas encore en service ; la démonstration ne prétend pas offrir un échange
privé d'adresse.

### 18. Comment empêchez-vous un chauffeur de mentir sur son arrivée ?

Aujourd'hui, `markArrived` atteste seulement la déclaration du chauffeur.
L'attente facturable est plafonnée par `maxWaitFee`, mais cela ne prouve pas sa
position. Une contestation et des preuves supplémentaires sont prévues pour la
suite ; l'arbitrage n'est pas encore implémenté. Nous exposons cette limite au
jury plutôt que d'annoncer une géolocalisation fiable.

## Déploiement, tests et limites

### 19. Qu'est-ce qui fonctionne réellement sur Base Sepolia ?

Le contrat vérifié à
[`0x4e9a3a44236eD8Fe5A641572977471a348EcC57a`](https://sepolia.basescan.org/address/0x4e9a3a44236eD8Fe5A641572977471a348EcC57a#code)
contient la demande, l'annulation, l'expiration, l'acceptation, l'arrivée, le
démarrage par secret, le délai du chauffeur et `withdraw`. Le frontend appelle
ce contrat avec deux rôles. La fin de course et les litiges restent des
fonctions non implémentées. Vérifier l'adresse et le commit utilisés le jour de
la présentation.

### 20. Quels tests avez-vous, et que ne prouvent-ils pas ?

À ce commit, `npm test` dans `contracts/` donne 40 tests réussis et 12 tests
marqués `todo`. Les tests couvrent les principaux cas valides, les rôles et les
reverts des fonctions déjà codées. Ils ne prouvent ni les fonctions encore
absentes, ni le fonctionnement d'une caméra, d'un portefeuille et du réseau en
conditions réelles. Le frontend compile et la CI passe ; il faut encore une
répétition interactive de bout en bout.

### 21. Pourquoi la démonstration utilise-t-elle des montants et délais réduits ?

Les montants USDC sont divisés par cent sur le contrat de test : par exemple
0,09 USDC de revenu net minimum et 0,03 USDC de caution chauffeur. Les délais
sont également raccourcis pour montrer une annulation ou une expiration en
quelques minutes. Le code garde les mêmes types de transitions ; ces paramètres
de démonstration ne sont pas les tarifs d'un service réel.

### 22. Pourquoi le Safe 2-sur-3 ne tranche-t-il pas encore les litiges ?

Le Safe et la fonction `rule` sont des travaux ultérieurs. Sur le déploiement
actuel, l'adresse de l'arbitre et celle de la trésorerie sont toutes deux celle
du déployeur. Aucune décision de litige ne peut encore être exécutée, car
`dispute`, `rule` et `defaultRule` retournent `NotImplemented`. Nous devons le
dire clairement si le jury interroge l'indépendance de l'arbitrage.

### 23. Pourquoi afficher des événements et relire les courses par identifiant ?

Les événements signalent rapidement les changements d'état. Les panneaux
relisent ensuite les données du contrat pour afficher l'état canonique. Le RPC
public limitait les recherches de logs à de petits intervalles ; l'interface
relit donc les 30 dernières courses par identifiant. C'est suffisant pour la
démo, mais ce n'est pas encore un historique complet à grande échelle.

### 24. Que faites-vous si Base Sepolia ou MetaMask échoue devant le jury ?

Nous vérifions à l'avance les deux comptes, la chaîne, l'ETH de gas, l'USDC et
les adresses de contrat. Si une transaction tarde ou échoue, nous expliquons
l'erreur et basculons vers un déploiement Hardhat local préparé. Nous annonçons
le changement de réseau ; une démo locale n'est pas une preuve de transaction
publique sur Base Sepolia.

### 25. Quelles sont les prochaines étapes et le chemin critique ?

D'abord l'attente, le no-show et le règlement de fin de course (#17–#19), puis
les écrans de fin de course (#20–#22), ensuite les litiges, le Safe et leurs
écrans (#23, #24, #27). Le relais (#25) peut avancer en parallèle et débloque
l'adresse/chat (#26) et les preuves GPS (#28). Le plan vise un gel du code le
20 novembre 2026 à 18 h, avant la préparation de la démonstration finale.

### 26. Quelles décisions attendez-vous du jury ?

Nous voulons vérifier si notre frontière de confiance est adaptée au projet,
si le secret de prise en charge suffit au modèle de menace, quelle extension
technique apporte le plus de valeur et quelle priorité donner aux fonctions
encore absentes. Nous noterons pour chaque retour une décision et un
responsable. Le [déroulé](intermediate-defence.md#questions-for-the-jury)
contient les questions à poser au jury.

## Références à ouvrir pendant les réponses

- [Déroulé et état du projet](intermediate-defence.md)
- [README : rôles et confiance](../README.md#roles-and-trust-target-system)
- [Spécification des états et des montants](contract-spec.md)
- [Contrat](../contracts/contracts/Ride.sol)
- [Tests du contrat](../contracts/test/Ride.ts)
- [Écran passager](../frontend/src/PassengerPanel.tsx) et [écran chauffeur](../frontend/src/DriverPanel.tsx)
