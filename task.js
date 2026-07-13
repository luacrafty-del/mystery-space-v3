// ===============================
// TASK SYSTEM
// ===============================

window.taskOpen = false;

window.openTask = function(){

    taskOpen = true;

    moveX = 0;
    moveY = 0;

    document.getElementById("taskBtn").style.display = "none";

    document.getElementById("taskOverlay").style.display = "flex";

};

window.closeTask = function(){

    taskOpen = false;

    document.getElementById("taskOverlay").style.display = "none";

};