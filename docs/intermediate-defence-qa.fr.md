# Soutenance intermédiaire — questions probables et réponses

Fiche orale pour les trois membres de l'équipe. Elle décrit le code de `main`
après le redéploiement Base Sepolia du 6 novembre 2026. Vérifier le commit et
les adresses avant de la présenter. Les réponses « prévu » décrivent le plan,
pas une fonctionnalité disponible.

**Comment lire cette fiche :** commence par l'histoire ci-dessous. Sous chaque
question, le premier paragraphe est la réponse courte que tu peux dire au jury.
Le paragraphe **En clair** explique l'idée avec des mots simples. Comprends
l'idée avant d'apprendre les noms de fonctions.

## Fairway expliqué depuis zéro

Imagine une application de VTC. Dans une application classique, l'entreprise
reçoit le paiement et décide ensuite qui sera payé. Dans Fairway, un **contrat
intelligent** joue le rôle d'une caisse automatique : c'est un programme
public sur la blockchain, avec des règles écrites à l'avance. Le passager et le
chauffeur utilisent l'application web, mais c'est le contrat qui conserve les
USDC et vérifie les actions autorisées.

Une course ressemble à ceci :

1. **Commande :** le passager choisit un trajet. L'application estime un prix.
   Son portefeuille autorise le paiement, puis le contrat bloque le prix et une
   provision maximale pour l'attente. « Bloquer » signifie que ni le passager
   ni l'équipe Fairway ne peuvent simplement reprendre cet argent : il faut
   suivre une règle du contrat.
2. **Acceptation :** un chauffeur voit la zone approximative, la distance et
   ce qu'il gagnerait. S'il accepte, il bloque une petite **caution** : une
   somme qu'il risque de perdre s'il ne respecte pas certains engagements.
3. **Arrivée :** le chauffeur annonce qu'il est là avant l'heure promise. Pour
   l'instant, c'est sa déclaration ; le contrat ne vérifie pas sa position GPS.
4. **Prise en charge :** le passager montre un QR code contenant un long secret.
   Le chauffeur le scanne et le contrat vérifie que c'est celui prévu pour
   cette course. La course passe à l'état « en cours ».
5. **Après la prise en charge :** c'est la limite actuelle. Le règlement de fin
   de course et les litiges sont encore absents. **Sur le contrat déployé, une
   course déjà démarrée ne dispose donc pas encore d'une sortie qui rend les
   fonds.** La démonstration utilise uniquement de petits montants de test.

Une **annulation avant la prise en charge** fonctionne déjà. Le contrat calcule
qui doit recevoir quoi, inscrit la somme dans un solde dû, puis la personne
clique sur « Withdraw » pour la retirer. C'est le scénario à utiliser pour
montrer un remboursement effectif.

**Exemple avec des chiffres ronds, uniquement pour comprendre :** si le prix
est de 10 USDC et la provision maximale d'attente de 2 USDC, le passager en
bloque 12. Un chauffeur qui accepte bloque aussi sa caution, par exemple
3 USDC. Si le passager annule pendant la période gratuite, les 12 USDC lui
reviennent et le chauffeur récupère ses 3 USDC via leurs retraits. Si le
chauffeur est en retard, le passager reçoit 12 + 3 USDC. Les montants de la
démo Base Sepolia sont différents et beaucoup plus petits ; regarde toujours
ceux affichés par l'application. **N'assimile pas la course démarrée à la
course annulée : aujourd'hui, seule la seconde peut montrer un retrait.**

### Petit lexique

| Mot | Traduction simple |
|---|---|
| Blockchain / Base Sepolia | Registre public sur lequel le programme fonctionne. Base Sepolia est un réseau de test. |
| Contrat intelligent | Programme qui garde les USDC et exécute les règles prévues. |
| Portefeuille / MetaMask | Application qui détient les clés d'un utilisateur et lui demande de signer ses actions. |
| USDC | Jeton utilisé pour le prix et les cautions ; l'ETH sert à payer les frais du réseau. |
| Gas | Frais payés au réseau pour enregistrer une action. |
| `approve` | Autorisation donnée au contrat de prendre un montant d'USDC du portefeuille. |
| Caution | Somme bloquée par le chauffeur quand il accepte. |
| `owed` / `withdraw` | Solde que le contrat doit à quelqu'un / action pour retirer ce solde. |
| État d'une course | Étape actuelle : demandée, acceptée, chauffeur arrivé, en cours ou annulée. |
| Empreinte / hash | Résumé calculé à partir d'un secret : on peut vérifier le secret sans le publier d'avance. |
| Relais | Service prévu pour transmettre l'adresse exacte et le chat hors de la blockchain. |
| Safe 2-sur-3 | Portefeuille prévu pour l'arbitrage : deux des trois responsables devraient approuver une action. Il n'est pas encore utilisé. |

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

**En clair :** Une base de données appartient à son exploitant : il peut changer une
ligne ou refuser un paiement. Le contrat est plutôt une tirelire avec une notice
publique et fixe. Cela ne rend pas toutes les étapes automatiques : il faut encore
écrire les règles de fin de course avant de pouvoir y confier une vraie course.

### 2. Est-ce vraiment décentralisé ?

La partie déjà implémentée ne donne pas au déployeur le pouvoir de changer les
paramètres ou de déplacer arbitrairement l'argent bloqué. Ce n'est pas un système
sans confiance : Circle peut geler l'USDC, Base peut retarder les transactions,
et le futur relais pourra retarder des messages. Le contrat actuel n'implémente
pas encore la sortie des fonds après une course démarrée ; nous ne présentons
donc pas ce parcours comme résolu.

**En clair :** « Décentralisé » ne veut pas dire « personne n'a de pouvoir ». L'équipe
ne peut pas réécrire ce contrat après son déploiement, mais nous dépendons toujours du
réseau Base et de Circle, qui émet l'USDC. Aujourd'hui, cette impossibilité de modifier
le contrat signifie aussi qu'une course démarrée ne peut pas être réparée sur place si
sa sortie manque.

### 3. Pourquoi USDC, et qui paie les frais de réseau ?

L'USDC donne une unité de compte plus stable que l'ETH pour afficher un prix et
une caution. Le passager et le chauffeur doivent quand même posséder de l'ETH
sur Base Sepolia pour payer le gas. L'émetteur USDC reste une dépendance : un gel
du jeton bloquerait aussi les transferts du contrat.

**En clair :** Pense à deux monnaies dans le même portefeuille : l'USDC sert à compter
le prix de la course ; l'ETH sert à payer le timbre pour envoyer chaque action au
réseau. Avoir assez d'USDC sans ETH ne permet donc pas de commander. « Stable » ne
signifie pas sans risque : Circle contrôle le jeton.

### 4. Pourquoi deux transactions « approuver puis commander/accepter » ?

L'ERC-20 ne permet pas au contrat de prélever l'USDC du portefeuille sans
autorisation. L'application demande `approve`, puis appelle `requestRide` ou
`acceptRide`. Elle vérifie l'autorisation existante pour éviter un nouvel
`approve` inutile. Une variante avec permis en une transaction est envisagée,
mais elle n'est pas implémentée.

**En clair :** C'est comme donner d'abord une autorisation de prélèvement limitée, puis
confirmer l'achat. `approve` donne l'autorisation ; `requestRide` ou `acceptRide`
réalise l'opération. Cela explique pourquoi MetaMask peut demander deux signatures, et
pourquoi une approbation déjà suffisante évite la première étape.

### 5. Comment le chauffeur connaît-il son revenu avant d'accepter ?

La demande contient la zone approximative, la distance déclarée et
`driverNet`. L'interface chauffeur les montre avant le bouton « Accept ».
Le contrat vérifie que le revenu net atteint le minimum configuré et ne dépasse
pas le prix après la commission. **Limite actuelle :** la distance et le tarif
estimés viennent du navigateur du passager ; le contrat ne vérifie pas un trajet
réel ou une distance routière. C'est un point à traiter avant un service réel.

**En clair :** Avant de dire oui, le chauffeur lit ce qu'il va toucher, comme un devis.
Le contrat vérifie un minimum et une cohérence arithmétique, mais il ne sait pas si le
passager a saisi une vraie destination. Le chiffre affiché est donc une estimation et
une donnée déclarée, pas une mesure indépendante du trajet.

## Parcours et argent

### 6. Où va l'argent à la commande ?

`requestRide` transfère au contrat `fare + maxWaitFee`. Le chauffeur bloque
séparément `driverBond` à l'acceptation. Les règles d'annulation déjà codées
créditent les sommes dues dans `owed`; chaque bénéficiaire appelle `withdraw`
pour recevoir son USDC. Le règlement normal après la fin de course est encore
une fonction à implémenter.

**En clair :** Imagine une enveloppe dans une caisse : le prix et le maximum d'attente
sont dans l'enveloppe du contrat, pas sur le compte bancaire de Fairway. La caution du
chauffeur rejoint la caisse. Pour une annulation, le contrat note à qui il doit
rembourser ; le clic « Withdraw » effectue le transfert. Après un trajet démarré, la
répartition finale manque encore.

### 7. Que se passe-t-il si personne n'accepte ?

Avant l'acceptation, le passager peut annuler et récupérer le montant bloqué.
Après `acceptWindow`, n'importe qui peut appeler `expire` : la demande passe à
`Cancelled` et le remboursement est crédité au passager. Il doit ensuite appeler
`withdraw`. Sur le déploiement de démonstration, la fenêtre d'acceptation est de
deux minutes.

**En clair :** Le passager ne doit pas dépendre d'un chauffeur qui ne répond jamais. Il
peut annuler lui-même ; après le délai, une autre personne peut aussi déclencher
l'expiration. « N'importe qui » signifie que l'appelant lance la règle automatique, pas
qu'il reçoit le remboursement du passager.

### 8. Que se passe-t-il si le chauffeur est en retard ?

Le chauffeur fixe un ETA à l'acceptation, limité à cinq minutes sur la démo.
Il doit appeler `markArrived` avant `arriveDeadline`. Sinon, n'importe qui peut
appeler `driverLate` : le passager récupère son prix, sa provision d'attente et
la caution du chauffeur, via `owed` puis `withdraw`.

**En clair :** Le chauffeur promet une heure d'arrivée. S'il n'annonce pas son arrivée à
temps, sa caution devient une pénalité et revient au passager avec l'argent de la
réservation. Quelqu'un doit tout de même envoyer la transaction `driverLate` et payer
ses frais de réseau pour déclencher ce résultat.

### 9. Qui peut annuler après l'acceptation ?

Le passager peut annuler gratuitement pendant la première minute sur la démo ;
ensuite une indemnité plafonnée est créditée au chauffeur. Si le chauffeur
annule, le passager reçoit le montant bloqué ainsi que sa caution. Une fois le
chauffeur arrivé, cette fonction d'annulation n'est plus disponible. Ces cas
sont testés dans `contracts/test/Ride.ts`.

**En clair :** Avant l'arrivée, les deux côtés peuvent se désister, mais pas avec la
même conséquence. Le passager paie une petite indemnité seulement après la période
gratuite ; le chauffeur qui abandonne perd sa caution. Après l'arrivée, ce bouton ne
marche plus : une autre règle serait nécessaire pour régler un désaccord.

### 10. Que se passe-t-il si le passager ne vient pas ou ne confirme pas la fin ?

La spécification prévoit `claimNoShow`, `claimCompleted`, une fenêtre de
contestation et des sorties après délai. **Ces fonctions retournent actuellement
`NotImplemented`.** Nous pouvons expliquer les règles prévues, mais nous ne
pouvons ni les démontrer ni promettre que le contrat déployé règle déjà ces cas.

**En clair :** C'est une question à laquelle il faut répondre franchement : le contrat
actuel ne sait pas encore traiter ces deux situations. Si le passager ne se présente pas
après l'arrivée, ou si une course a commencé sans être terminée, les fonds
correspondants peuvent rester bloqués sur ce déploiement. Ajouter du code dans une
future PR ne modifie pas ce contrat déjà déployé : il faudra un nouveau déploiement.

### 11. Pourquoi créditer `owed` plutôt que payer immédiatement ?

Le bénéficiaire retire lui-même les fonds. Une transition d'état ne dépend donc
pas de la capacité du destinataire à recevoir un transfert à cet instant.
`withdraw` met le solde à zéro avant le transfert et utilise une protection
contre la réentrance. Le test de retrait après un règlement de fin de course
reste à écrire, car ce règlement n'existe pas encore.

**En clair :** Au lieu de tenter un paiement pendant chaque changement d'état, le
contrat tient un carnet de dettes. La personne vient ensuite retirer ce qui lui est dû.
Le solde est effacé avant l'envoi de l'USDC pour qu'un appel répété ne retire pas deux
fois la même somme.

## QR, données et sécurité

### 12. Pourquoi avoir abandonné le PIN à quatre chiffres ?

L'empreinte du secret est publique dès la demande. Avec seulement 10 000 PIN
possibles, un observateur peut tous les hacher hors chaîne et retrouver le bon.
L'application génère 32 octets aléatoires ; retrouver ce secret à partir de son
empreinte devient impraticable. Le QR est seulement un moyen commode de le
transmettre au chauffeur présent.

**En clair :** Une empreinte est comme un résultat de calcul visible par tous. Pour un
code de quatre chiffres, il suffit de calculer les 10 000 résultats possibles et de
chercher lequel correspond. Un nombre aléatoire de 32 octets offre un nombre de
possibilités gigantesque ; le QR permet simplement de transporter ce long nombre sans le
recopier.

### 13. Que vérifie exactement `startRide` ?

La course doit être à l'état `Arrived`, l'appelant doit être le chauffeur
assigné, et `keccak256(abi.encode(pickupSecret))` doit correspondre à
`pickupCommit`. Le contrat calcule alors les minutes d'attente payantes, les
plafonne à `maxWaitFee` et passe à `InProgress`. Un mauvais secret échoue avant
la demande de signature grâce à la simulation côté interface, puis serait aussi
refusé par le contrat.

**En clair :** Le contrat vérifie trois portes successives : le chauffeur est-il le bon,
la course est-elle à la bonne étape, et le secret correspond-il ? Si une porte échoue,
la course ne démarre pas. La simulation du navigateur évite souvent d'ouvrir MetaMask
pour une action qui échouerait, mais la décision finale reste celle du contrat.

### 14. Le QR prouve-t-il que les deux personnes se sont rencontrées ?

Il prouve que le chauffeur possède le secret donné par le passager ; il ne
prouve pas une identité ni une position GPS. Une capture d'écran ou un partage
volontaire contourne l'idée de rencontre physique. Nous recommandons de ne
montrer le QR qu'à l'arrivée et le contrat ne permet qu'un seul démarrage par
course. Une preuve plus forte demanderait un mécanisme supplémentaire.

**En clair :** Quelqu'un peut envoyer une photo du QR à distance. Le contrat voit
seulement que le bon secret a été présenté ; il ne voit ni les personnes ni leur
localisation. Il faut donc éviter de décrire ce QR comme une preuve infaillible de
rencontre physique.

### 15. Que se passe-t-il si le passager perd le secret ?

Le navigateur l'enregistre localement avant la demande de transaction. Si le
passager change de navigateur, efface ses données ou perd l'appareil, le QR ne
peut pas être reconstruit depuis l'empreinte publique. L'interface avertit de
ce cas. Une sortie après délai ou un protocole de récupération est nécessaire
pour le produit complet ; la sortie après arrivée n'est pas encore implémentée.

**En clair :** Le secret n'est pas enregistré en clair sur la blockchain, donc on ne
peut pas demander au contrat de le redonner. Le navigateur qui a créé la course le garde
sur cet appareil. Perdre cet appareil ou ses données peut empêcher le démarrage, et le
contrat actuel ne possède pas encore une sortie après l'arrivée pour débloquer
proprement cette situation.

### 16. Le stockage local du secret est-il parfaitement sûr ?

Non. Il évite de publier le secret sur la chaîne avant la prise en charge, mais
un navigateur compromis ou une faille XSS pourrait le lire. C'est un compromis
de prototype ; il faudrait auditer le frontend et définir une meilleure gestion
des secrets avant une mise en production.

**En clair :** « Local » veut dire stocké dans le navigateur du passager, pas dans un
coffre inviolable. Une page malveillante ou une faille du site pourrait le lire. Le
prototype réduit le risque de publication publique du secret, mais il ne garantit pas
une sécurité de niveau production.

### 17. Pourquoi ne pas publier l'adresse exacte sur la chaîne ?

La chaîne est publique et durable. Nous y inscrivons seulement une zone
geohash de cinq caractères, environ cinq kilomètres, et une distance. L'adresse
exacte et le chat sont prévus pour un relais hors chaîne (#25 et #26). Ce relais
n'est pas encore en service ; la démonstration ne prétend pas offrir un échange
privé d'adresse.

**En clair :** Une blockchain ressemble à une affiche que tout le monde peut relire
longtemps. Y mettre « 12 rue X » exposerait l'adresse personnelle du passager. Le
geohash donne seulement une zone approximative ; l'adresse exacte devra passer par un
canal privé qui n'est pas encore développé.

### 18. Comment empêchez-vous un chauffeur de mentir sur son arrivée ?

Aujourd'hui, `markArrived` atteste seulement la déclaration du chauffeur.
L'attente facturable est plafonnée par `maxWaitFee`, mais cela ne prouve pas sa
position. Une contestation et des preuves supplémentaires sont prévues pour la
suite ; l'arbitrage n'est pas encore implémenté. Nous exposons cette limite au
jury plutôt que d'annoncer une géolocalisation fiable.

**En clair :** Le bouton « Je suis là » ne demande aucune preuve GPS. Le contrat se fie
à l'action du chauffeur pour commencer le compteur d'attente ; le plafond limite
l'argent en jeu, sans empêcher un mensonge. C'est un risque identifié, pas un problème
déjà résolu.

## Déploiement, tests et limites

### 19. Qu'est-ce qui fonctionne réellement sur Base Sepolia ?

Le contrat vérifié à
[`0x4e9a3a44236eD8Fe5A641572977471a348EcC57a`](https://sepolia.basescan.org/address/0x4e9a3a44236eD8Fe5A641572977471a348EcC57a#code)
contient la demande, l'annulation, l'expiration, l'acceptation, l'arrivée, le
démarrage par secret, le délai du chauffeur et `withdraw`. Le frontend appelle
ce contrat avec deux rôles. La fin de course et les litiges restent des
fonctions non implémentées. Vérifier l'adresse et le commit utilisés le jour de
la présentation.

**En clair :** « Déployé » veut dire qu'une copie précise du contrat existe sur le
réseau public de test. On peut appeler les fonctions déjà écrites de cette copie, mais
pas lui ajouter après coup les fonctions manquantes. L'application web est l'interface ;
elle ne peut pas inventer un règlement que le contrat ne sait pas faire.

### 20. Quels tests avez-vous, et que ne prouvent-ils pas ?

À ce commit, `npm test` dans `contracts/` donne 40 tests réussis et 12 tests
marqués `todo`. Les tests couvrent les principaux cas valides, les rôles et les
reverts des fonctions déjà codées. Ils ne prouvent ni les fonctions encore
absentes, ni le fonctionnement d'une caméra, d'un portefeuille et du réseau en
conditions réelles. Le frontend compile et la CI passe ; il faut encore une
répétition interactive de bout en bout.

**En clair :** Un test automatique est une répétition contrôlée : on crée une situation
et on vérifie le résultat attendu. Quarante répétitions réussies donnent confiance dans
les cas couverts, mais elles ne remplacent pas un essai avec deux téléphones, deux
comptes, une caméra et un réseau réel. Les douze `todo` signalent des scénarios encore
non testés ou non codés.

### 21. Pourquoi la démonstration utilise-t-elle des montants et délais réduits ?

Les montants USDC sont divisés par cent sur le contrat de test : par exemple
0,09 USDC de revenu net minimum et 0,03 USDC de caution chauffeur. Les délais
sont également raccourcis pour montrer une annulation ou une expiration en
quelques minutes. Le code garde les mêmes types de transitions ; ces paramètres
de démonstration ne sont pas les tarifs d'un service réel.

**En clair :** Sur le réseau de test, on veut montrer plusieurs étapes en quelques
minutes et dépenser très peu d'USDC de test. On réduit donc les montants et certains
délais. Cela facilite la présentation ; cela ne valide pas les tarifs, la réglementation
ou l'économie d'un service commercial.

### 22. Pourquoi le Safe 2-sur-3 ne tranche-t-il pas encore les litiges ?

Le Safe et la fonction `rule` sont des travaux ultérieurs. Sur le déploiement
actuel, l'adresse de l'arbitre et celle de la trésorerie sont toutes deux celle
du déployeur. Aucune décision de litige ne peut encore être exécutée, car
`dispute`, `rule` et `defaultRule` retournent `NotImplemented`. Nous devons le
dire clairement si le jury interroge l'indépendance de l'arbitrage.

**En clair :** Un Safe 2-sur-3 fonctionnerait comme trois responsables dont deux doivent
signer une décision. Il est prévu pour éviter qu'une seule personne tranche seule un
litige. Aujourd'hui, ce mécanisme n'est pas branché et les fonctions de litige ne
marchent pas : il serait faux de dire que l'arbitrage est déjà indépendant.

### 23. Pourquoi afficher des événements et relire les courses par identifiant ?

Les événements signalent rapidement les changements d'état. Les panneaux
relisent ensuite les données du contrat pour afficher l'état canonique. Le RPC
public limitait les recherches de logs à de petits intervalles ; l'interface
relit donc les 30 dernières courses par identifiant. C'est suffisant pour la
démo, mais ce n'est pas encore un historique complet à grande échelle.

**En clair :** Un événement est une notification publique : « la course 2 vient d'être
acceptée ». L'interface reçoit le signal puis relit le contrat, qui reste la source
fiable pour connaître l'état. Lire seulement les 30 dernières courses évite la limite du
fournisseur RPC pendant la démo, mais ne constitue pas un moteur de recherche complet.

### 24. Que faites-vous si Base Sepolia ou MetaMask échoue devant le jury ?

Nous vérifions à l'avance les deux comptes, la chaîne, l'ETH de gas, l'USDC et
les adresses de contrat. Si une transaction tarde ou échoue, nous expliquons
l'erreur et basculons vers un déploiement Hardhat local préparé. Nous annonçons
le changement de réseau ; une démo locale n'est pas une preuve de transaction
publique sur Base Sepolia.

**En clair :** Le plan B consiste à faire tourner une petite blockchain sur
l'ordinateur. Elle permet de montrer le fonctionnement des règles si Base Sepolia est
lent, mais elle n'a pas la même valeur de preuve publique. Le jury doit savoir
clairement sur quel réseau chaque action est réalisée.

### 25. Quelles sont les prochaines étapes et le chemin critique ?

D'abord l'attente, le no-show et le règlement de fin de course (#17–#19), puis
les écrans de fin de course (#20–#22), ensuite les litiges, le Safe et leurs
écrans (#23, #24, #27). Le relais (#25) peut avancer en parallèle et débloque
l'adresse/chat (#26) et les preuves GPS (#28). Le plan vise un gel du code le
20 novembre 2026 à 18 h, avant la préparation de la démonstration finale.

**En clair :** Le chemin critique est l'ordre des tâches qui se bloquent entre elles. On
doit d'abord savoir terminer et répartir l'argent d'une course avant de construire les
écrans et les litiges qui dépendent de ce résultat. Le relais peut être développé à
côté, car il ne déplace pas les fonds.

### 26. Quelles décisions attendez-vous du jury ?

Nous voulons vérifier si notre frontière de confiance est adaptée au projet,
si le secret de prise en charge suffit au modèle de menace, quelle extension
technique apporte le plus de valeur et quelle priorité donner aux fonctions
encore absentes. Nous noterons pour chaque retour une décision et un
responsable. Le [déroulé](intermediate-defence.md#questions-for-the-jury)
contient les questions à poser au jury.

**En clair :** Le jury n'est pas là seulement pour voir une démo : il peut signaler que
notre modèle de sécurité ou notre ordre de travail est mauvais. Une bonne réponse
consiste à noter ce qu'il recommande, décider si cela change le plan, et attribuer un
responsable. Il ne faut pas improviser une fonctionnalité inexistante pour éviter une
critique.

## Références à ouvrir pendant les réponses

- [Déroulé et état du projet](intermediate-defence.md)
- [README : rôles et confiance](../README.md#roles-and-trust-target-system)
- [Spécification des états et des montants](contract-spec.md)
- [Contrat](../contracts/contracts/Ride.sol)
- [Tests du contrat](../contracts/test/Ride.ts)
- [Écran passager](../frontend/src/PassengerPanel.tsx) et [écran chauffeur](../frontend/src/DriverPanel.tsx)
